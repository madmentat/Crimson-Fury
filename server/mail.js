'use strict';
/* Crimson Fury online — отправка писем подтверждения через postfix на .202.
   Письмо: логотип игры (вложение CID) + кнопка подтверждения адреса. */
const fs = require('fs');
const path = require('path');
const nodemailer = require('nodemailer');
const cfg = require('./config.json');

const LOGO_PATH = path.join(__dirname, '..', 'icon.png');

const transporter = nodemailer.createTransport({
  host: cfg.smtp.host,
  port: cfg.smtp.port,
  secure: cfg.smtp.secure,
  auth: { user: cfg.smtp.user, pass: cfg.smtp.pass },
  tls: { servername: 'mail.madmentat.ru' }
});

function esc(s) {
  return String(s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}

function buildHtml(nickname, link) {
  const nick = nickname ? ' <span style="color:#c8c8c8;">(' + esc(nickname) + ')</span>' : '';
  return [
    '<div style="background:#101018;padding:28px 12px;font-family:Arial,Helvetica,sans-serif;">',
    '  <table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 auto;background:#181824;border:1px solid #33334a;border-radius:10px;max-width:520px;width:100%;">',
    '    <tr><td style="padding:26px 30px 10px 30px;text-align:center;">',
    '      <img src="cid:logo@crimsonfury" width="96" height="96" alt="Crimson Fury" style="border-radius:12px;display:inline-block;">',
    '    </td></tr>',
    '    <tr><td style="padding:6px 30px 0 30px;text-align:center;color:#ffd700;font-size:26px;font-weight:bold;letter-spacing:2px;">',
    '      CRIMSON FURY',
    '    </td></tr>',
    '    <tr><td style="padding:14px 34px 4px 34px;text-align:center;color:#e8e8f0;font-size:15px;line-height:1.5;">',
    '      Подтвердите адрес электронной почты', nick,
    '    </td></tr>',
    '    <tr><td style="padding:10px 34px 6px 34px;text-align:center;color:#a8a8c0;font-size:13px;line-height:1.5;">',
    '      Одна кнопка — и адрес закреплён за вашим профилем:<br>никнейм, рейтинг MMR и сетевые бои в лобби.',
    '    </td></tr>',
    '    <tr><td style="padding:18px 34px 8px 34px;text-align:center;">',
    '      <a href="' + esc(link) + '" style="display:inline-block;background:#b01828;color:#ffffff;text-decoration:none;font-size:16px;font-weight:bold;padding:14px 34px;border-radius:8px;letter-spacing:1px;">',
    '        ПОДТВЕРДИТЬ АДРЕС',
    '      </a>',
    '    </td></tr>',
    '    <tr><td style="padding:10px 34px 24px 34px;text-align:center;color:#70708a;font-size:11px;line-height:1.6;word-break:break-all;">',
    '      Если кнопка не работает, скопируйте ссылку в браузер:<br>',
    '      <span style="color:#9090b0;">' + esc(link) + '</span><br>',
    '      Ссылка действует 24 часа.',
    '    </td></tr>',
    '  </table>',
    '</div>'
  ].join('\n');
}

async function sendConfirm(email, nickname, link) {
  const attachments = [];
  try {
    if (fs.existsSync(LOGO_PATH)) {
      attachments.push({ filename: 'logo.png', path: LOGO_PATH, cid: 'logo@crimsonfury' });
    }
  } catch (e) { /* письмо уйдёт без логотипа */ }
  const info = await transporter.sendMail({
    from: '"' + cfg.smtp.fromName + '" <' + cfg.smtp.user + '>',
    to: email,
    subject: 'Crimson Fury — подтверждение адреса',
    text: 'Подтвердите адрес электронной почты Crimson Fury:\n' + link + '\n\nСсылка действует 24 часа.\n',
    html: buildHtml(nickname, link),
    attachments: attachments
  });
  return info;
}

module.exports = { transporter, sendConfirm };