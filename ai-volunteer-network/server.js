require('dotenv').config();
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const session = require('express-session');
const passport = require('passport');
const GoogleStrategy = require('passport-google-oauth20').Strategy;
const FacebookStrategy = require('passport-facebook').Strategy;
const GitHubStrategy = require('passport-github2').Strategy;
const mongoose = require('mongoose');
const MongoStore = require('connect-mongo');
const cookieParser = require('cookie-parser');
const helmet = require('helmet');
const compression = require('compression');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const fetch = require('node-fetch');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
    cors: { origin: true, credentials: true }
});

const PORT = process.env.PORT || 3000;
const MONGO_URL = process.env.MONGO_URL || 'mongodb+srv://...'; // Бесплатная MongoDB Atlas
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(64).toString('hex');
const JWT_SECRET = process.env.JWT_SECRET || crypto.randomBytes(32).toString('hex');

// ========== MongoDB ==========
mongoose.connect(MONGO_URL || 'mongodb://127.0.0.1:27017/ai-network')
    .then(() => console.log('✅ MongoDB подключена'))
    .catch(err => {
        console.log('⚠️ MongoDB не подключена, используем память:', err.message);
    });

// ========== Модели ==========
const userSchema = new mongoose.Schema({
    provider: String,
    providerId: String,
    email: { type: String, unique: true, sparse: true },
    name: String,
    avatar: String,
    totalPoints: { type: Number, default: 0 },
    tasksCompleted: { type: Number, default: 0 },
    totalUptime: { type: Number, default: 0 },
    createdAt: { type: Date, default: Date.now },
    lastSeen: Date,
    settings: {
        cpuLimit: { type: Number, default: 50 },
        notifications: { type: Boolean, default: true }
    }
});

const chatSchema = new mongoose.Schema({
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    messages: [{
        role: { type: String, enum: ['user', 'ai'], required: true },
        content: String,
        timestamp: { type: Date, default: Date.now }
    }],
    createdAt: { type: Date, default: Date.now },
    updatedAt: { type: Date, default: Date.now }
});

const User = mongoose.models.User || mongoose.model('User', userSchema);
const Chat = mongoose.models.Chat || mongoose.model('Chat', chatSchema);

// ========== Middleware ==========
app.use(helmet({
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false
}));
app.use(compression());
app.use(cookieParser());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));

// Сессии
const sessionMiddleware = session({
    secret: SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    store: MONGO_URL ? MongoStore.create({ mongoUrl: MONGO_URL }) : undefined,
    cookie: {
        maxAge: 30 * 24 * 60 * 60 * 1000, // 30 дней
        secure: process.env.NODE_ENV === 'production',
        httpOnly: true,
        sameSite: 'lax'
    }
});
app.use(sessionMiddleware);
app.use(passport.initialize());
app.use(passport.session());

// ========== Passport ==========
passport.serializeUser((user, done) => done(null, user.id));
passport.deserializeUser(async (id, done) => {
    try {
        const user = await User.findById(id);
        done(null, user);
    } catch(e) { done(e); }
});

// Google
if (process.env.GOOGLE_CLIENT_ID) {
    passport.use(new GoogleStrategy({
        clientID: process.env.GOOGLE_CLIENT_ID,
        clientSecret: process.env.GOOGLE_CLIENT_SECRET,
        callbackURL: `${process.env.BASE_URL || `http://localhost:${PORT}`}/auth/google/callback`,
        scope: ['profile', 'email']
    }, oauthCallback));
}

// Facebook
if (process.env.FACEBOOK_APP_ID) {
    passport.use(new FacebookStrategy({
        clientID: process.env.FACEBOOK_APP_ID,
        clientSecret: process.env.FACEBOOK_APP_SECRET,
        callbackURL: `${process.env.BASE_URL || `http://localhost:${PORT}`}/auth/facebook/callback`,
        profileFields: ['id', 'displayName', 'photos', 'email']
    }, oauthCallback));
}

// GitHub
if (process.env.GITHUB_CLIENT_ID) {
    passport.use(new GitHubStrategy({
        clientID: process.env.GITHUB_CLIENT_ID,
        clientSecret: process.env.GITHUB_CLIENT_SECRET,
        callbackURL: `${process.env.BASE_URL || `http://localhost:${PORT}`}/auth/github/callback`,
        scope: ['user:email']
    }, oauthCallback));
}

async function oauthCallback(accessToken, refreshToken, profile, done) {
    try {
        let user = await User.findOne({
            provider: profile.provider,
            providerId: profile.id
        });

        if (!user) {
            user = await User.create({
                provider: profile.provider,
                providerId: profile.id,
                email: profile.emails?.[0]?.value || '',
                name: profile.displayName || profile.username || 'Пользователь',
                avatar: profile.photos?.[0]?.value || ''
            });
        }

        user.lastSeen = new Date();
        await user.save();
        done(null, user);
    } catch(e) { done(e); }
}

// ========== Маршруты авторизации ==========
app.get('/auth/google', passport.authenticate('google'));
app.get('/auth/google/callback', passport.authenticate('google', {
    successRedirect: '/app',
    failureRedirect: '/login?error=google'
}));

app.get('/auth/facebook', passport.authenticate('facebook'));
app.get('/auth/facebook/callback', passport.authenticate('facebook', {
    successRedirect: '/app',
    failureRedirect: '/login?error=facebook'
}));

app.get('/auth/github', passport.authenticate('github'));
app.get('/auth/github/callback', passport.authenticate('github', {
    successRedirect: '/app',
    failureRedirect: '/login?error=github'
}));

app.get('/auth/user', (req, res) => {
    if (req.isAuthenticated()) {
        res.json({
            id: req.user._id,
            name: req.user.name,
            email: req.user.email,
            avatar: req.user.avatar,
            totalPoints: req.user.totalPoints,
            tasksCompleted: req.user.tasksCompleted,
            totalUptime: req.user.totalUptime,
            settings: req.user.settings
        });
    } else {
        res.json(null);
    }
});

app.get('/auth/logout', (req, res) => {
    req.logout(() => {
        res.redirect('/');
    });
});

// ========== API чата ==========
app.get('/api/chat/history', async (req, res) => {
    if (!req.isAuthenticated()) return res.status(401).json({ error: 'Не авторизован' });
    
    try {
        let chat = await Chat.findOne({ userId: req.user._id });
        if (!chat) {
            chat = await Chat.create({ userId: req.user._id, messages: [] });
        }
        res.json(chat.messages.slice(-50)); // Последние 50 сообщений
    } catch(e) {
        res.status(500).json({ error: e.message });
    }
});

app.post('/api/chat/message', async (req, res) => {
    if (!req.isAuthenticated()) return res.status(401).json({ error: 'Не авторизован' });
    
    try {
        const { message } = req.body;
        if (!message) return res.status(400).json({ error: 'Пустое сообщение' });

        let chat = await Chat.findOne({ userId: req.user._id });
        if (!chat) {
            chat = await Chat.create({ userId: req.user._id, messages: [] });
        }

        // Добавляем сообщение пользователя
        chat.messages.push({ role: 'user', content: message });
        
        // Генерируем ответ AI (здесь можно подключить реальный AI)
        const aiResponse = generateAIResponse(message, req.user.name, chat.messages);
        chat.messages.push({ role: 'ai', content: aiResponse });
        
        chat.updatedAt = new Date();
        await chat.save();

        res.json({
            userMessage: { role: 'user', content: message },
            aiMessage: { role: 'ai', content: aiResponse }
        });
    } catch(e) {
        res.status(500).json({ error: e.message });
    }
});

function generateAIResponse(message, userName, history) {
    const greetings = ['привет', 'здравствуй', 'hello', 'hi', 'добрый день'];
    const lower = message.toLowerCase();
    
    if (greetings.some(g => lower.includes(g))) {
        return `Привет, ${userName}! 👋 Я AI Network Assistant. Чем могу помочь?`;
    }
    if (lower.includes('баланс') || lower.includes('баллы') || lower.includes('очки')) {
        return 'Ваши баллы можно увидеть на главной панели. За каждую выполненную задачу вы получаете виртуальные баллы! 💰';
    }
    if (lower.includes('как') || lower.includes('что')) {
        return 'Вы участвуете в добровольной сети распределённых вычислений. Ваш компьютер помогает научным исследованиям и обучению AI. Всё прозрачно и безопасно! 🧠';
    }
    
    const responses = [
        'Интересно! Расскажите подробнее.',
        'Я понял. Продолжайте.',
        'Хороший вопрос. Давайте разберёмся.',
        'Спасибо за сообщение! Чем ещё могу помочь?',
        'Ваше участие очень ценно для сети! 🚀'
    ];
    return responses[Math.floor(Math.random() * responses.length)];
}

// ========== API статистики ==========
app.get('/api/stats', async (req, res) => {
    try {
        const totalUsers = await User.countDocuments();
        const totalTasks = await User.aggregate([{ $group: { _id: null, total: { $sum: '$tasksCompleted' } } }]);
        const totalPoints = await User.aggregate([{ $group: { _id: null, total: { $sum: '$totalPoints' } } }]);
        
        res.json({
            totalUsers,
            totalTasks: totalTasks[0]?.total || 0,
            totalPoints: totalPoints[0]?.total || 0,
            workersOnline: io.engine.clientsCount
        });
    } catch(e) {
        res.json({ totalUsers: 0, totalTasks: 0, totalPoints: 0, workersOnline: 0 });
    }
});

// ========== Страницы ==========
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'landing.html'));
});

app.get('/login', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'login.html'));
});

app.get('/app', (req, res) => {
    if (!req.isAuthenticated()) return res.redirect('/login');
    res.sendFile(path.join(__dirname, 'public', 'app.html'));
});

app.get('/download', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'download.html'));
});

// ========== Скачивание десктопного приложения ==========
app.get('/api/download/:platform', (req, res) => {
    const { platform } = req.params;
    const files = {
        'windows': { path: 'releases/AI-Network-Setup.exe', name: 'AI-Network-Setup.exe' },
        'macos': { path: 'releases/AI-Network.dmg', name: 'AI-Network.dmg' },
        'linux': { path: 'releases/AI-Network.AppImage', name: 'AI-Network.AppImage' },
        'zip': { path: 'releases/AI-Network-Source.zip', name: 'AI-Network-Source.zip' }
    };
    
    const file = files[platform];
    if (!file) return res.status(404).json({ error: 'Платформа не найдена' });

    const filePath = path.join(__dirname, file.path);
    if (!fs.existsSync(filePath)) {
        // Если файла нет — отдаём исходный код
        const zipPath = path.join(__dirname, 'releases', 'AI-Network-Source.zip');
        if (fs.existsSync(zipPath)) {
            return res.download(zipPath, 'AI-Network-Source.zip');
        }
        return res.status(404).json({ error: 'Файл не найден' });
    }
    
    res.download(filePath, file.name);
});

// ========== WebSocket с сессиями ==========
io.use((socket, next) => {
    sessionMiddleware(socket.request, {}, next);
});

const workers = new Map();
let newsCache = [];
let lastNewsUpdate = 0;

async function fetchNews() {
    try {
        const sources = [
            'https://news.google.com/rss?hl=ru&gl=RU&ceid=RU:ru',
            'https://lenta.ru/rss',
        ];
        
        const allNews = [];
        for (const url of sources) {
            try {
                const response = await fetch(url);
                const text = await response.text();
                const items = text.match(/<item>[\s\S]*?<\/item>/g) || [];
                items.forEach(item => {
                    const title = (item.match(/<title>(.*?)<\/title>/) || [])[1] || '';
                    const link = (item.match(/<link>(.*?)<\/link>/) || [])[1] || '';
                    const pubDate = (item.match(/<pubDate>(.*?)<\/pubDate>/) || [])[1] || '';
                    if (title && link) {
                        allNews.push({
                            title: cleanHtml(title),
                            link,
                            date: pubDate,
                            source: url.includes('google') ? 'Google News' : 'Lenta.ru'
                        });
                    }
                });
            } catch(e) {}
        }
        
        newsCache = allNews.slice(0, 50);
        lastNewsUpdate = Date.now();
        io.emit('newsUpdate', newsCache);
    } catch(e) {}
}

function cleanHtml(str) {
    return str.replace(/<[^>]*>/g, '').replace(/&amp;/g, '&')
              .replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim();
}

fetchNews();
setInterval(fetchNews, 6 * 60 * 60 * 1000);

io.on('connection', (socket) => {
    const userId = socket.request.session?.passport?.user;
    
    if (userId) {
        workers.set(socket.id, { userId, joinedAt: Date.now(), totalFlops: 0 });
        io.emit('workersUpdate', workers.size);
        
        // Отправляем новости
        socket.emit('newsUpdate', newsCache);
    }

    socket.on('consentGiven', (info) => {
        const worker = workers.get(socket.id);
        if (worker) {
            worker.info = info;
            worker.active = true;
            
            // Генерируем задачу
            const task = generateTask();
            socket.emit('newTask', task);
        }
    });

    socket.on('taskResult', async (result) => {
        const worker = workers.get(socket.id);
        if (worker && worker.userId) {
            worker.totalFlops += result.flops || 0;
            
            // Обновляем пользователя в БД
            await User.findByIdAndUpdate(worker.userId, {
                $inc: {
                    totalPoints: result.points || 10,
                    tasksCompleted: 1,
                    totalUptime: Math.floor((Date.now() - worker.joinedAt) / 1000)
                },
                $set: { lastSeen: new Date() }
            });

            socket.emit('reward', {
                points: result.points || 10,
                totalPoints: worker.totalFlops
            });
            
            io.emit('taskCompleted', { workerId: socket.id });
        }
        
        // Новая задача
        const task = generateTask();
        socket.emit('newTask', task);
    });

    socket.on('disconnect', () => {
        workers.delete(socket.id);
        io.emit('workersUpdate', workers.size);
    });
});

let currentTaskId = 0;
function generateTask() {
    const types = ['matrix_multiply', 'prime_search', 'hash_demo', 'ai_inference'];
    return {
        id: ++currentTaskId,
        type: types[Math.floor(Math.random() * types.length)],
        reward: Math.floor(Math.random() * 100) + 10,
        createdAt: Date.now()
    };
}

server.listen(PORT, () => {
    console.log(`
╔════════════════════════════════════╗
║   🧠 AI VOLUNTEER NETWORK        ║
║   http://localhost:${PORT}          ║
║                                    ║
║   Авторизация:                    ║
║   - Google OAuth                  ║
║   - Facebook OAuth                ║
║   - GitHub OAuth                  ║
║                                    ║
║   Чат с историей                  ║
║   Десктопное приложение          ║
╚════════════════════════════════════╝
    `);
});
