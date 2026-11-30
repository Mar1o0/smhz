<?php
/**
 * Конфигурация Яндекс SMTP для отправки заявок с формы обратной связи.
 * Пароль берётся из переменной окружения SMHZ_SMTP_PASS или задаётся ниже.
 */
if (PHP_SAPI !== 'cli' && realpath($_SERVER['SCRIPT_FILENAME'] ?? '') === __FILE__) {
    http_response_code(403);
    exit;
}

return [
    // Сервер исходящей почты Яндекса (единый для @yandex.by, @yandex.ru, @ya.ru и Яндекс 360)
    'smtp_host'     => 'smtp.yandex.ru',
    'smtp_port'     => 465,

    // Полный email на Яндексе, от имени которого будет идти авторизация и отправка
    'smtp_user'     => getenv('SMHZ_SMTP_USER') ?: 'vlad.dikevich@yandex.ru',

    // ВАЖНО: нужен пароль приложения (Яндекс ID -> Безопасность -> Пароли приложений -> Почта),
    // обычный пароль от аккаунта Яндекс SMTP отклонит с ошибкой 535.
    'smtp_pass'     => getenv('SMHZ_SMTP_PASS') ?: 'qhmptiqqnjgtckjq',

    'from_name'     => 'ЗАО «СтройМонтажХимЗащита»',

    // Адрес получателя заявок (тестовая почта; для боевой замените на info.smhz@yandex.by)
    'to_email'      => 'vladdikevich@mail.ru',

    // Если smtp_pass не заполнен на боевом Linux-хостинге — пробовать встроенную mail()
    'fallback_mail' => false,
];
