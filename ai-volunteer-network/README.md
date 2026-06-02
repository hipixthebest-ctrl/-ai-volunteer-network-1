# 🧠 AI Volunteer Network

Добровольная сеть распределённых вычислений для научных исследований и обучения AI.

## 🚀 Быстрый старт

1. Клонируйте репозиторий
2. `npm install`
3. Создайте `.env` файл
4. `npm start`

## 🌍 Деплой на Render.com

1. Зарегистрируйтесь на [Render.com](https://render.com)
2. New Web Service → Connect GitHub
3. Настройки:
   - Build Command: `npm install`
   - Start Command: `node server.js`
4. Добавьте Environment Variables из `.env.example`

## 🔐 OAuth настройка

### Google:
1. [Google Cloud Console](https://console.cloud.google.com) → APIs & Services → Credentials
2. Create OAuth 2.0 Client ID
3. Redirect URI: `https://ваш-домен.onrender.com/auth/google/callback`

### Facebook:
1. [Facebook Developers](https://developers.facebook.com) → My Apps
2. Facebook Login → Settings
3. Redirect URI: `https://ваш-домен.onrender.com/auth/facebook/callback`

### GitHub:
1. [GitHub Settings](https://github.com/settings/developers) → OAuth Apps
2. Callback URL: `https://ваш-домен.onrender.com/auth/github/callback`

## 📱 Установка как PWA

Откройте сайт в браузере телефона и нажмите "Установить приложение".
