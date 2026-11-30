<?php
/**
 * Серверный обработчик формы обратной связи ЗАО «СтройМонтажХимЗащита».
 * Отправляет заявки через Яндекс SMTP (SSL 465 / STARTTLS 587) без сторонних библиотек.
 */
declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['ok' => false, 'error' => 'Метод запроса не поддерживается.'], JSON_UNESCAPED_UNICODE);
    exit;
}

// Honeypot против спам-ботов
if (!empty($_POST['website'])) {
    echo json_encode(['ok' => true], JSON_UNESCAPED_UNICODE);
    exit;
}

$configPath = __DIR__ . '/mail-config.php';
if (!is_file($configPath)) {
    http_response_code(500);
    echo json_encode(['ok' => false, 'error' => 'Не найден файл конфигурации api/mail-config.php.'], JSON_UNESCAPED_UNICODE);
    exit;
}

$cfg = require $configPath;
$captchaSecret = (string)($cfg['captcha_secret'] ?? hash('sha256', ((string)($cfg['smtp_pass'] ?? '')) . '|' . __DIR__ . '|smhz-captcha-v1'));

/**
 * Простой файловый антиспам (rate-limit + защита от повторного использования капчи).
 */
function smhzAntispamDir(): string
{
    $dir = rtrim(sys_get_temp_dir(), "\\/") . DIRECTORY_SEPARATOR . 'smhz_antispam';
    if (!is_dir($dir)) {
        @mkdir($dir, 0755, true);
    }
    return $dir;
}

function smhzCleanupAntispam(string $dir): void
{
    if (random_int(1, 20) !== 1) {
        return;
    }
    $now = time();
    $files = @glob($dir . DIRECTORY_SEPARATOR . '*');
    if (!is_array($files)) {
        return;
    }
    foreach ($files as $file) {
        $mtime = @filemtime($file);
        if ($mtime !== false && ($now - $mtime) > 1800) {
            @unlink($file);
        }
    }
}

$antispamDir = smhzAntispamDir();
smhzCleanupAntispam($antispamDir);

$clientIp = (string)($_SERVER['REMOTE_ADDR'] ?? 'unknown');
$rateFile = $antispamDir . DIRECTORY_SEPARATOR . 'rate_' . hash('sha256', $clientIp) . '.json';
$now = time();

$rateHandle = @fopen($rateFile, 'c+');
$rateData = ['attempts' => [], 'sent' => []];
if ($rateHandle !== false) {
    flock($rateHandle, LOCK_EX);
    $rawRate = stream_get_contents($rateHandle);
    if ($rawRate !== false && $rawRate !== '') {
        $decodedRate = json_decode($rawRate, true);
        if (is_array($decodedRate)) {
            $rateData['attempts'] = array_values(array_filter(
                (array)($decodedRate['attempts'] ?? []),
                static fn($ts): bool => is_int($ts) && ($now - $ts) <= 600
            ));
            $rateData['sent'] = array_values(array_filter(
                (array)($decodedRate['sent'] ?? []),
                static fn($ts): bool => is_int($ts) && ($now - $ts) <= 900
            ));
        }
    }

    if (count($rateData['attempts']) >= 15) {
        flock($rateHandle, LOCK_UN);
        fclose($rateHandle);
        http_response_code(429);
        echo json_encode(['ok' => false, 'error' => 'Слишком много попыток отправки. Повторите через несколько минут.'], JSON_UNESCAPED_UNICODE);
        exit;
    }

    $lastSent = !empty($rateData['sent']) ? (int)end($rateData['sent']) : 0;
    if (count($rateData['sent']) >= 5 || ($lastSent > 0 && ($now - $lastSent) < 15)) {
        flock($rateHandle, LOCK_UN);
        fclose($rateHandle);
        http_response_code(429);
        echo json_encode(['ok' => false, 'error' => 'Заявка уже отправлена недавно. Подождите немного перед повторной отправкой.'], JSON_UNESCAPED_UNICODE);
        exit;
    }

    $rateData['attempts'][] = $now;
    ftruncate($rateHandle, 0);
    rewind($rateHandle);
    fwrite($rateHandle, json_encode($rateData));
    fflush($rateHandle);
    flock($rateHandle, LOCK_UN);
    fclose($rateHandle);
}

$fullname = trim((string)($_POST['fullname'] ?? ''));
$contact  = trim((string)($_POST['contact'] ?? ''));
$service  = trim((string)($_POST['service'] ?? 'Не указано'));
$message  = trim((string)($_POST['message'] ?? ''));

if (
    mb_strlen($fullname) < 2 || mb_strlen($fullname) > 160 ||
    mb_strlen($contact) < 5 || mb_strlen($contact) > 160 ||
    mb_strlen($message) < 10 || mb_strlen($message) > 5000
) {
    http_response_code(422);
    echo json_encode(['ok' => false, 'error' => 'Проверьте обязательные поля формы.'], JSON_UNESCAPED_UNICODE);
    exit;
}

if (preg_match_all('/https?:\/\//i', $message) > 2) {
    http_response_code(422);
    echo json_encode(['ok' => false, 'error' => 'Сообщение отклонено фильтром антиспама (слишком много ссылок).'], JSON_UNESCAPED_UNICODE);
    exit;
}

// Серверная проверка капчи (одноразовый HMAC-токен + срок жизни 5 минут)
$captchaToken = trim((string)($_POST['captcha_token'] ?? ''));
$captchaAnswer = preg_replace('/\s+/', '', trim((string)($_POST['captcha_answer'] ?? '')));

if ($captchaToken === '' || $captchaAnswer === '') {
    http_response_code(422);
    echo json_encode([
        'ok' => false,
        'captcha_error' => true,
        'error' => 'Пройдите проверку на робота перед отправкой заявки.',
    ], JSON_UNESCAPED_UNICODE);
    exit;
}

$tokenParts = explode('.', $captchaToken, 2);
if (count($tokenParts) !== 2) {
    http_response_code(422);
    echo json_encode([
        'ok' => false,
        'captcha_error' => true,
        'captcha_expired' => true,
        'error' => 'Некорректный токен проверки. Обновите пример.',
    ], JSON_UNESCAPED_UNICODE);
    exit;
}

[$payloadB64, $sig] = $tokenParts;
$expectedSig = hash_hmac('sha256', $payloadB64, $captchaSecret);
if (!hash_equals($expectedSig, $sig)) {
    http_response_code(422);
    echo json_encode([
        'ok' => false,
        'captcha_error' => true,
        'captcha_expired' => true,
        'error' => 'Подпись проверки недействительна. Обновите пример.',
    ], JSON_UNESCAPED_UNICODE);
    exit;
}

$payloadJson = base64_decode($payloadB64, true);
$payload = is_string($payloadJson) ? json_decode($payloadJson, true) : null;
if (!is_array($payload) || empty($payload['n']) || empty($payload['e']) || empty($payload['h'])) {
    http_response_code(422);
    echo json_encode([
        'ok' => false,
        'captcha_error' => true,
        'captcha_expired' => true,
        'error' => 'Данные проверки повреждены. Обновите пример.',
    ], JSON_UNESCAPED_UNICODE);
    exit;
}

$nonce = preg_replace('/[^a-f0-9]/', '', (string)$payload['n']);
$expires = (int)$payload['e'];
$expectedAnswerHash = (string)$payload['h'];
$usedLockFile = $antispamDir . DIRECTORY_SEPARATOR . 'used_' . $nonce . '.lock';

if ($nonce === '' || $now > $expires || is_file($usedLockFile)) {
    http_response_code(422);
    echo json_encode([
        'ok' => false,
        'captcha_error' => true,
        'captcha_expired' => true,
        'error' => 'Время проверки истекло. Решите новый пример.',
    ], JSON_UNESCAPED_UNICODE);
    exit;
}

$actualAnswerHash = hash_hmac('sha256', $nonce . '|' . $captchaAnswer, $captchaSecret);
if (!hash_equals($expectedAnswerHash, $actualAnswerHash)) {
    http_response_code(422);
    echo json_encode([
        'ok' => false,
        'captcha_error' => true,
        'error' => 'Неверный ответ. Попробуйте решить пример ещё раз.',
    ], JSON_UNESCAPED_UNICODE);
    exit;
}

@file_put_contents($usedLockFile, (string)$now, LOCK_EX);

$cleanHeader = static fn(string $v): string => str_replace(["\r", "\n", "\0"], ' ', $v);

$toEmail   = $cleanHeader((string)($cfg['to_email'] ?? ''));
$smtpUser  = $cleanHeader((string)($cfg['smtp_user'] ?? ''));
$smtpPass  = (string)($cfg['smtp_pass'] ?? '');
$smtpHost  = (string)($cfg['smtp_host'] ?? 'smtp.yandex.ru');
$smtpPort  = (int)($cfg['smtp_port'] ?? 465);
$fromName  = $cleanHeader((string)($cfg['from_name'] ?? 'ЗАО «СтройМонтажХимЗащита»'));
$fallback  = (bool)($cfg['fallback_mail'] ?? false);

$subjectText = $cleanHeader('Запрос КП с сайта smhz.by: ' . $service);
$body = "Запрос коммерческого предложения с сайта smhz.by\r\n"
      . "--------------------------------------------\r\n"
      . "ФИО / Организация: {$fullname}\r\n"
      . "Контакт (тел./email): {$contact}\r\n"
      . "Направление работ: {$service}\r\n\r\n"
      . "Описание объекта и задачи:\r\n{$message}\r\n";

$replyTo = filter_var($contact, FILTER_VALIDATE_EMAIL) ? $cleanHeader($contact) : '';

/**
 * Чтение многострочного ответа SMTP (RFC 5321).
 *
 * @return array{code:int, raw:string}
 */
function smtpReadResponse($socket): array
{
    $raw = '';
    $code = 0;
    while (($line = fgets($socket, 1024)) !== false) {
        $raw .= $line;
        if (strlen($line) >= 3 && ctype_digit(substr($line, 0, 3))) {
            $code = (int)substr($line, 0, 3);
        }
        if (strlen($line) < 4 || $line[3] === ' ') {
            break;
        }
    }
    return ['code' => $code, 'raw' => trim($raw)];
}

/**
 * Отправка SMTP-команды и проверка ожидаемого кода ответа.
 */
function smtpCommand($socket, string $cmd, array $expectedCodes): array
{
    fwrite($socket, $cmd . "\r\n");
    $res = smtpReadResponse($socket);
    if (!in_array($res['code'], $expectedCodes, true)) {
        throw new RuntimeException('SMTP ошибка (' . $res['code'] . '): ' . $res['raw']);
    }
    return $res;
}

/**
 * Кодирование заголовка в UTF-8 Base64 (RFC 2047).
 */
function encodeMimeHeader(string $text): string
{
    return '=?UTF-8?B?' . base64_encode($text) . '?=';
}

/**
 * Отправка письма через Яндекс SMTP (SSL 465 или STARTTLS 587).
 */
function sendViaYandexSmtp(array $params): void
{
    $host = $params['host'];
    $port = $params['port'];
    $user = $params['user'];
    $pass = $params['pass'];
    $to   = $params['to'];

    if (!extension_loaded('openssl')) {
        throw new RuntimeException('На сервере не включено PHP-расширение openssl.');
    }

    $remote = ($port === 465 ? 'ssl://' : 'tcp://') . $host . ':' . $port;
    $errno = 0;
    $errstr = '';
    $socket = @stream_socket_client($remote, $errno, $errstr, 12, STREAM_CLIENT_CONNECT);
    if (!$socket) {
        throw new RuntimeException("Не удалось подключиться к {$host}:{$port} — {$errstr} ({$errno})");
    }

    stream_set_timeout($socket, 12);

    try {
        $greet = smtpReadResponse($socket);
        if ($greet['code'] !== 220) {
            throw new RuntimeException('SMTP приветствие отклонено: ' . $greet['raw']);
        }

        $ehloHost = preg_replace('/[^a-zA-Z0-9.-]/', '', (string)($_SERVER['HTTP_HOST'] ?? 'localhost')) ?: 'localhost';
        smtpCommand($socket, 'EHLO ' . $ehloHost, [250]);

        if ($port === 587) {
            smtpCommand($socket, 'STARTTLS', [220]);
            if (!@stream_socket_enable_crypto($socket, true, STREAM_CRYPTO_METHOD_TLS_CLIENT)) {
                throw new RuntimeException('Не удалось установить TLS-соединение (STARTTLS).');
            }
            smtpCommand($socket, 'EHLO ' . $ehloHost, [250]);
        }

        smtpCommand($socket, 'AUTH LOGIN', [334]);
        smtpCommand($socket, base64_encode($user), [334]);
        smtpCommand($socket, base64_encode($pass), [235]);

        // Для Яндекса MAIL FROM обязан совпадать с аккаунтом авторизации
        smtpCommand($socket, 'MAIL FROM:<' . $user . '>', [250]);
        smtpCommand($socket, 'RCPT TO:<' . $to . '>', [250, 251]);
        smtpCommand($socket, 'DATA', [354]);

        $domain = substr(strrchr($user, '@') ?: '@yandex.by', 1);
        $msgId = '<' . bin2hex(random_bytes(12)) . '@' . $domain . '>';

        $headers = [
            'Date: ' . date('r'),
            'Message-ID: ' . $msgId,
            'From: ' . encodeMimeHeader($params['fromName']) . ' <' . $user . '>',
            'To: <' . $to . '>',
            'Subject: ' . encodeMimeHeader($params['subject']),
            'MIME-Version: 1.0',
            'Content-Type: text/plain; charset=UTF-8',
            'Content-Transfer-Encoding: base64',
        ];
        if ($params['replyTo'] !== '') {
            $headers[] = 'Reply-To: <' . $params['replyTo'] . '>';
        }

        $payload = implode("\r\n", $headers) . "\r\n\r\n" . chunk_split(base64_encode($params['body']));
        // Экранируем ведущую точку по RFC 5321 (dot-stuffing)
        $payload = preg_replace('/^\./m', '..', $payload);

        fwrite($socket, $payload . "\r\n.\r\n");
        $dataRes = smtpReadResponse($socket);
        if ($dataRes['code'] !== 250) {
            throw new RuntimeException('SMTP отклонил письмо (' . $dataRes['code'] . '): ' . $dataRes['raw']);
        }

        @fwrite($socket, "QUIT\r\n");
    } finally {
        fclose($socket);
    }
}

function smhzRecordSent(string $rateFile, int $now): void
{
    $fh = @fopen($rateFile, 'c+');
    if ($fh === false) {
        return;
    }
    flock($fh, LOCK_EX);
    $raw = stream_get_contents($fh);
    $data = is_string($raw) && $raw !== '' ? json_decode($raw, true) : null;
    if (!is_array($data)) {
        $data = ['attempts' => [], 'sent' => []];
    }
    $data['sent'] = array_values(array_filter(
        (array)($data['sent'] ?? []),
        static fn($ts): bool => is_int($ts) && ($now - $ts) <= 900
    ));
    $data['sent'][] = $now;
    ftruncate($fh, 0);
    rewind($fh);
    fwrite($fh, json_encode($data));
    fflush($fh);
    flock($fh, LOCK_UN);
    fclose($fh);
}

try {
    if ($toEmail === '' || !filter_var($toEmail, FILTER_VALIDATE_EMAIL)) {
        throw new RuntimeException('Укажите корректный to_email в api/mail-config.php.');
    }

    if ($smtpPass !== '' && $smtpUser !== '' && $smtpUser !== 'your-login@yandex.by') {
        sendViaYandexSmtp([
            'host'     => $smtpHost,
            'port'     => $smtpPort,
            'user'     => $smtpUser,
            'pass'     => $smtpPass,
            'fromName' => $fromName,
            'to'       => $toEmail,
            'replyTo'  => $replyTo,
            'subject'  => $subjectText,
            'body'     => $body,
        ]);
        smhzRecordSent($rateFile, $now);
        echo json_encode(['ok' => true, 'delivered' => true, 'transport' => 'yandex_smtp'], JSON_UNESCAPED_UNICODE);
        exit;
    }

    if ($fallback) {
        $mailHeaders = [
            'MIME-Version: 1.0',
            'Content-Type: text/plain; charset=UTF-8',
            'From: noreply@smhz.by',
        ];
        if ($replyTo !== '') {
            $mailHeaders[] = 'Reply-To: ' . $replyTo;
        }
        $sent = @mail($toEmail, encodeMimeHeader($subjectText), $body, implode("\r\n", $mailHeaders));
        if ($sent) {
            smhzRecordSent($rateFile, $now);
            echo json_encode(['ok' => true, 'delivered' => true, 'transport' => 'php_mail'], JSON_UNESCAPED_UNICODE);
            exit;
        }
    }

    http_response_code(500);
    echo json_encode([
        'ok' => false,
        'error' => 'SMTP Яндекс не настроен: укажите smtp_user и пароль приложения smtp_pass в api/mail-config.php.',
    ], JSON_UNESCAPED_UNICODE);
} catch (Throwable $e) {
    http_response_code(500);
    echo json_encode([
        'ok' => false,
        'error' => $e->getMessage(),
    ], JSON_UNESCAPED_UNICODE);
}
