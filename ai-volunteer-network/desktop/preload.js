const { contextBridge, ipcRenderer } = require('electron');

// Безопасный мост между Node.js и браузером
contextBridge.exposeInMainWorld('electronAPI', {
    // Конфигурация
    getConfig: () => ipcRenderer.invoke('get-config'),
    setConfig: (config) => ipcRenderer.invoke('set-config', config),
    
    // Задачи
    taskCompleted: (data) => ipcRenderer.invoke('task-completed', data),
    
    // Утилиты
    getLogFolder: () => ipcRenderer.invoke('get-log-folder'),
    openExternal: (url) => ipcRenderer.invoke('open-external', url),
    
    // События от главного процесса
    onConfigLoad: (callback) => {
        ipcRenderer.on('load-config', (event, config) => callback(config));
    },
    onComputingUpdate: (callback) => {
        ipcRenderer.on('computing-update', (event, data) => callback(data));
    },
    onComputingStopped: (callback) => {
        ipcRenderer.on('computing-stopped', () => callback());
    },
    onUpdateAvailable: (callback) => {
        ipcRenderer.on('update-available', () => callback());
    },
    
    // Очистка слушателей
    removeAllListeners: (channel) => {
        ipcRenderer.removeAllListeners(channel);
    }
});
