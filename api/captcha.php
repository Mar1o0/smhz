<?php
declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
header('Pragma: no-cache');

if ($_SERVER['REQUEST_METHOD'] !== 'GET') {
    http_response_code(405);
    echo json_encode(['ok' => false, 'error' => 'Метод не поддерживается.'], JSON_UNESCAPED_UNICODE);
    exit;
}

$configPath = __DIR__ . '/mail-config.php';
$config = is_file($configPath) ? require $configPath : [];
$secret = (string)($config['captcha_secret'] ?? hash('sha256', ((string)($config['smtp_pass'] ?? '')) . '|' . __DIR__ . '|smhz-captcha-v1'));

$op = random_int(0, 1);
if ($op === 0) {
    $a = random_int(11, 45);
    $b = random_int(2, 9);
    $answer = (string)($a + $b);
    $expr = "{$a}+{$b}=?";
} else {
    $a = random_int(15, 49);
    $b = random_int(2, 12);
    $answer = (string)($a - $b);
    $expr = "{$a}-{$b}=?";
}

$nonce = bin2hex(random_bytes(12));
$expires = time() + 300;
$answerHash = hash_hmac('sha256', $nonce . '|' . $answer, $secret);
$payload = base64_encode(json_encode([
    'n' => $nonce,
    'e' => $expires,
    'h' => $answerHash,
], JSON_UNESCAPED_SLASHES));
$sig = hash_hmac('sha256', $payload, $secret);
$token = $payload . '.' . $sig;

$width = 220;
$height = 68;
$palette = ['#0F1E32', '#1B365D', '#254D80', '#9E2A2B', '#1E3A5F'];

$noiseLines = '';
for ($i = 0; $i < 6; $i++) {
    $x1 = random_int(0, 40);
    $y1 = random_int(6, $height - 6);
    $x2 = random_int($width - 40, $width);
    $y2 = random_int(6, $height - 6);
    $cx = random_int(50, $width - 50);
    $cy = random_int(4, $height - 4);
    $stroke = $i % 2 === 0 ? '#B8C4D4' : '#D0D8E4';
    $noiseLines .= sprintf(
        '<path d="M%d %d Q %d %d %d %d" fill="none" stroke="%s" stroke-width="1.35" opacity="0.85"/>',
        $x1,
        $y1,
        $cx,
        $cy,
        $x2,
        $y2,
        $stroke
    );
}

$dots = '';
for ($i = 0; $i < 16; $i++) {
    $cx = random_int(8, $width - 8);
    $cy = random_int(8, $height - 8);
    $r = random_int(1, 2);
    $dots .= sprintf('<circle cx="%d" cy="%d" r="%d" fill="#8FA0B5" opacity="0.55"/>', $cx, $cy, $r);
}

$chars = str_split($expr);
$count = count($chars);
$step = ($width - 36) / max(1, $count);
$letters = '';
foreach ($chars as $idx => $ch) {
    $x = (int)round(20 + $idx * $step + random_int(-3, 3));
    $y = random_int(40, 48);
    $rot = random_int(-14, 14);
    $size = random_int(25, 30);
    $color = $palette[array_rand($palette)];
    $safeChar = htmlspecialchars($ch, ENT_QUOTES | ENT_XML1, 'UTF-8');
    $letters .= sprintf(
        '<text x="%d" y="%d" font-family="monospace, sans-serif" font-size="%d" font-weight="700" fill="%s" transform="rotate(%d %d %d)">%s</text>',
        $x,
        $y,
        $size,
        $color,
        $rot,
        $x + 7,
        $y - 8,
        $safeChar
    );
}

$svg = sprintf(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 %d %d" width="%d" height="%d" role="img" aria-label="Арифметическая проверка на робота">'
    . '<rect width="%d" height="%d" rx="8" fill="#F4F6F9"/>'
    . '<path d="M0 22 H%d M0 46 H%d M55 0 V%d M110 0 V%d M165 0 V%d" stroke="#E2E8F0" stroke-width="1"/>'
    . '%s%s%s'
    . '</svg>',
    $width,
    $height,
    $width,
    $height,
    $width,
    $height,
    $width,
    $width,
    $height,
    $height,
    $height,
    $noiseLines,
    $dots,
    $letters
);

echo json_encode([
    'ok' => true,
    'token' => $token,
    'svg' => $svg,
    'ttl' => 300,
], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
