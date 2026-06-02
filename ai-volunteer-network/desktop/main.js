const { app, BrowserWindow, Tray, Menu, dialog, shell, ipcMain, nativeTheme } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

// ========== Настройки ==========
const Store = require('electron-store');
const store = new Store({
    defaults: {
        cpuLimit: 50,
        autoStart: true,
        minimizeToTray: true,
        notifications: true,
        darkMode: true,
        tasksCompleted: 0,
        totalPoints: 0,
        totalUptime: 0,
        workerId: crypto.randomBytes(16).toString('hex'),
        serverUrl: 'https://ai-network.onrender.com'
    },
    name: 'ai-network-config'
});

// ========== Автозапуск ==========
const AutoLaunch = require('auto-launch');
const autoLauncher = new AutoLaunch({
    name: 'AI Network',
    path: app.getPath('exe')
});

if (store.get('autoStart')) {
    autoLauncher.enable().catch(() => {});
}

// ========== Глобальные переменные ==========
let mainWindow = null;
let tray = null;
let workerTimer = null;
let currentTask = null;
let isComputing = false;
let startTime = Date.now();

// ========== Иконка в трее ==========
function createTray() {
    const trayIcon = nativeImage.createFromDataURL(
        'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAABHNCSVQICAgIfAhkiAAAAAlwSFlzAAAAdgAAAHYBTnsmCAAAABl0RVh0U29mdHdhcmUAd3d3Lmlua3NjYXBlLm9yZ5vuPBoAAAEESURBVDiNpZMxTsNAEEX/rNeJAoILSHS5ABUFN6DgBhwgN6DgBhRcwA0ouUF8AiQKJArXkWJ7ZyhYFCtjR/KKJ83s/G/2z+5yRAQAYIzBfd/v7vf7x4fD4SEisLZtL6Io+hKRGQCEiBAEAQCg73sAwGazOSuK4mW5XPJSKaU0TSe7Smut5nmez+fz9yCKD/NCa903m8VvCAXT6RRhkpw/eBQAIK016boujuNnrfVRVBIi+rbvt/lffLvXnufheDx2WTAIgi8RyeY5pBfR5x+Ef5WIBpeH4gApAHh8fJz1Fb8XttYURV9RFP3i5C8Ksiy7Ksvyoeu6SwjhwzAMbxGOBoBXrbVRCjDG4K4AsLbtdz+d4w9bmLchzD+FcAAAAABJRU5ErkJggg=='
    );
    tray = new Tray(trayIcon);
    
    const contextMenu = Menu.buildFromTemplate([
        { 
            label: 'AI Volunteer Network',
            enabled: false,
            icon: trayIcon
        },
        { type: 'separator' },
        { 
            label: `Баллы: ${store.get('totalPoints')}`,
            enabled: false
        },
        { 
            label: `Задач: ${store.get('tasksCompleted')}`,
            enabled: false
        },
        { type: 'separator' },
        {
            label: 'Открыть приложение',
            click: () => {
                if (mainWindow) {
                    mainWindow.show();
                    mainWindow.focus();
                } else {
                    createWindow();
                }
            }
        },
        {
            label: 'Приостановить вычисления',
            type: 'checkbox',
            checked: false,
            click: (item) => {
                if (item.checked) {
                    stopComputing();
                } else {
                    startComputing();
                }
            }
        },
        { type: 'separator' },
        {
            label: 'CPU: ' + store.get('cpuLimit') + '%',
            enabled: false
        },
        {
            label: 'Закрыть',
            click: () => {
                app.isQuitting = true;
                app.quit();
            }
        }
    ]);

    tray.setToolTip('AI Volunteer Network');
    tray.setContextMenu(contextMenu);
    
    tray.on('double-click', () => {
        if (mainWindow) {
            mainWindow.show();
            mainWindow.focus();
        }
    });
}

// ========== Главное окно ==========
function createWindow() {
    mainWindow = new BrowserWindow({
        width: 1200,
        height: 800,
        minWidth: 800,
        minHeight: 600,
        title: 'AI Volunteer Network',
        icon: path.join(__dirname, 'icons', 'icon.png'),
        frame: true,
        show: false,
        backgroundColor: '#050510',
        webPreferences: {
            preload: path.join(__dirname, 'preload.js'),
            nodeIntegration: false,
            contextIsolation: true,
            sandbox: false
        }
    });

    // Загружаем страницу
    const isDev = process.argv.includes('--dev');
    if (isDev) {
        mainWindow.loadURL('http://localhost:3000/app');
        mainWindow.webContents.openDevTools();
    } else {
        mainWindow.loadFile(path.join(__dirname, 'renderer.html'));
    }

    // Показываем когда готово
    mainWindow.once('ready-to-show', () => {
        mainWindow.show();
        
        // Проверяем обновления
        if (!isDev) {
            checkForUpdates();
        }
    });

    // Сворачивание в трей
    mainWindow.on('close', (event) => {
        if (!app.isQuitting && store.get('minimizeToTray')) {
            event.preventDefault();
            mainWindow.hide();
        }
    });

    mainWindow.on('closed', () => {
        mainWindow = null;
    });

    // Загружаем сохранённые данные в renderer
    mainWindow.webContents.on('did-finish-load', () => {
        mainWindow.webContents.send('load-config', {
            cpuLimit: store.get('cpuLimit'),
            tasksCompleted: store.get('tasksCompleted'),
            totalPoints: store.get('totalPoints'),
            totalUptime: store.get('totalUptime'),
            workerId: store.get('workerId'),
            serverUrl: store.get('serverUrl'),
            notifications: store.get('notifications')
        });
    });
}

// ========== Вычисления ==========
function startComputing() {
    if (isComputing) return;
    isComputing = true;
    startTime = Date.now();
    
    workerTimer = setInterval(() => {
        if (!isComputing) return;
        
        // Симуляция вычислений
        const cpuLimit = store.get('cpuLimit') / 100;
        const flops = Math.floor(Math.random() * 1000000 * cpuLimit);
        
        // Отправляем в renderer
        if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send('computing-update', {
                flops: flops,
                uptime: Math.floor((Date.now() - startTime) / 1000),
                cpuUsage: Math.floor(Math.random() * store.get('cpuLimit'))
            });
        }
        
        // Обновляем статистику
        store.set('totalUptime', (store.get('totalUptime') || 0) + 2);
    }, 2000);
}

function stopComputing() {
    isComputing = false;
    if (workerTimer) {
        clearInterval(workerTimer);
        workerTimer = null;
    }
    
    if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('computing-stopped');
    }
}

// ========== Обновления ==========
const { autoUpdater } = require('electron-updater');

function checkForUpdates() {
    autoUpdater.autoDownload = false;
    
    autoUpdater.on('update-available', () => {
        if (mainWindow) {
            mainWindow.webContents.send('update-available');
        }
        
        dialog.showMessageBox(mainWindow, {
            type: 'info',
            title: 'Доступно обновление',
            message: 'Новая версия AI Network готова к установке.',
            detail: 'Скачать и установить сейчас?',
            buttons: ['Да', 'Позже'],
            defaultId: 0
        }).then((result) => {
            if (result.response === 0) {
                autoUpdater.downloadUpdate();
            }
        });
    });

    autoUpdater.on('update-downloaded', () => {
        dialog.showMessageBox(mainWindow, {
            type: 'info',
            title: 'Обновление загружено',
            message: 'Обновление будет установлено при следующем запуске.',
            buttons: ['Перезапустить сейчас', 'Позже'],
            defaultId: 0
        }).then((result) => {
            if (result.response === 0) {
                autoUpdater.quitAndInstall();
            }
        });
    });

    autoUpdater.on('error', (error) => {
        console.error('Ошибка обновления:', error);
    });

    autoUpdater.checkForUpdates().catch(() => {});
}

// ========== IPC handlers ==========
ipcMain.handle('get-config', () => {
    return {
        cpuLimit: store.get('cpuLimit'),
        tasksCompleted: store.get('tasksCompleted'),
        totalPoints: store.get('totalPoints'),
        totalUptime: store.get('totalUptime'),
        workerId: store.get('workerId'),
        serverUrl: store.get('serverUrl'),
        notifications: store.get('notifications')
    };
});

ipcMain.handle('set-config', (event, config) => {
    for (const [key, value] of Object.entries(config)) {
        store.set(key, value);
    }
    
    if (config.autoStart !== undefined) {
        if (config.autoStart) {
            autoLauncher.enable().catch(() => {});
        } else {
            autoLauncher.disable().catch(() => {});
        }
    }
    
    return { success: true };
});

ipcMain.handle('task-completed', (event, data) => {
    const tasks = store.get('tasksCompleted') + 1;
    const points = store.get('totalPoints') + (data.points || 10);
    
    store.set('tasksCompleted', tasks);
    store.set('totalPoints', points);
    
    // Уведомление
    if (store.get('notifications')) {
        new Notification({
            title: '✅ Задача выполнена',
            body: `+${data.points || 10} баллов. Всего: ${points}`,
            silent: false
        }).show();
    }
    
    return { tasksCompleted: tasks, totalPoints: points };
});

ipcMain.handle('get-log-folder', () => {
    return app.getPath('userData');
});

ipcMain.handle('open-external', (event, url) => {
    shell.openExternal(url);
});

// ========== Жизненный цикл приложения ==========
app.whenReady().then(() => {
    createWindow();
    
    if (store.get('minimizeToTray')) {
        createTray();
    }
    
    if (store.get('autoStart') !== false) {
        startComputing();
    }
});

app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
        app.quit();
    }
});

app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
        createWindow();
    }
});

app.on('before-quit', () => {
    app.isQuitting = true;
    stopComputing();
});

// Обработка краша
process.on('uncaughtException', (error) => {
    console.error('Необработанная ошибка:', error);
    dialog.showErrorBox(
        'AI Network - Ошибка',
        `Произошла непредвиденная ошибка:\n${error.message}\n\nПриложение будет перезапущено.`
    );
    app.relaunch();
    app.exit(1);
});
