const express = require('express');
const http = require('http');
const socketIo = require('socket.io');
const fs = require('fs');
const { Client: WhatsAppClient, LocalAuth } = require('whatsapp-web.js');
const { TelegramClient } = require('telegram');
const { StringSession } = require('telegram/sessions');
const TelegramBot = require('node-telegram-bot-api');
const cors = require('cors');
const path = require('path');

const PORT = 3000;

// ==================== KONFIGÜRASYON ====================
const API_ID = 2040;
const API_HASH = 'b18441a1ff607e10a989891a5462e627';

// ==================== DOSYA YOLLARI ====================
const SESSIONS_DIR = './sessions';
const WHATSAPP_SESSIONS = './sessions/whatsapp';
const TELEGRAM_SESSIONS = './sessions/telegram';
const BOTS_FILE = './bots.json';
const MESSAGES_FILE = './messages.json';
const CONFIG_FILE = './config.json';

if (!fs.existsSync(SESSIONS_DIR)) fs.mkdirSync(SESSIONS_DIR, { recursive: true });
if (!fs.existsSync(WHATSAPP_SESSIONS)) fs.mkdirSync(WHATSAPP_SESSIONS, { recursive: true });
if (!fs.existsSync(TELEGRAM_SESSIONS)) fs.mkdirSync(TELEGRAM_SESSIONS, { recursive: true });

// ==================== DEĞİŞKENLER ====================
let whatsappClients = {};
let telegramClients = {};
let telegramBots = {};
let sessions = {
    whatsapp: {},
    telegram: {}
};
let bots = [];
let messages = [];
let config = {
    sendSpeed: 3000,
    isSending: false,
    selectedChats: [],
    selectedBots: [],
    loopMode: true,
    prefix: '@'
};

let totalSent = 0;
let loopCount = 0;
let isSending = false;
let loopActive = false;

// ==================== EXPRESS ====================
const app = express();
const server = http.createServer(app);
const io = socketIo(server, {
    cors: { origin: "*" },
    transports: ['websocket', 'polling']
});

app.use(cors());
app.use(express.json());

// ==================== GÖMÜLÜ HTML ====================
const HTML = `<!DOCTYPE html>
<html lang="tr">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Multi Sender Pro</title>
    <style>
        * { margin: 0; padding: 0; box-sizing: border-box; }
        body {
            font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
            background: #0a0a0a;
            color: #fff;
            min-height: 100vh;
            padding: 10px;
            background-image: radial-gradient(circle at 20% 50%, #1a1a2e 0%, #0a0a0a 100%);
        }
        .container {
            max-width: 1200px;
            margin: 0 auto;
            background: rgba(20, 20, 40, 0.95);
            border-radius: 20px;
            padding: 20px;
            box-shadow: 0 0 60px rgba(0, 150, 255, 0.1);
            border: 1px solid rgba(255, 255, 255, 0.05);
        }
        .header {
            display: flex;
            justify-content: space-between;
            align-items: center;
            padding-bottom: 20px;
            border-bottom: 2px solid rgba(255, 255, 255, 0.05);
            margin-bottom: 20px;
            flex-wrap: wrap;
            gap: 15px;
        }
        .header h1 {
            font-size: 28px;
            background: linear-gradient(135deg, #0088cc, #25D366);
            -webkit-background-clip: text;
            -webkit-text-fill-color: transparent;
            font-weight: 800;
        }
        .header .subtitle {
            font-size: 12px;
            color: #555;
            -webkit-text-fill-color: #555;
        }
        .status-badge {
            display: flex;
            align-items: center;
            gap: 12px;
            background: rgba(255,255,255,0.05);
            padding: 10px 20px;
            border-radius: 30px;
            border: 1px solid rgba(255,255,255,0.05);
        }
        .status-dot {
            width: 12px;
            height: 12px;
            border-radius: 50%;
            display: inline-block;
            transition: all 0.3s;
        }
        .status-dot.online { background: #25D366; box-shadow: 0 0 20px rgba(37,211,102,0.4); }
        .status-dot.offline { background: #ff4444; box-shadow: 0 0 20px rgba(255,68,68,0.4); }
        .status-dot.sending { background: #ffaa00; animation: pulse 0.6s infinite; }
        .status-dot.always { background: #ff0066; animation: pulse 0.3s infinite; box-shadow: 0 0 30px rgba(255,0,102,0.6); }
        @keyframes pulse {
            0%, 100% { transform: scale(1); opacity: 1; }
            50% { transform: scale(1.5); opacity: 0.5; }
        }
        .status-text { font-size: 13px; color: #888; }

        .grid-2 {
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 20px;
        }
        .grid-3 {
            display: grid;
            grid-template-columns: 1fr 1fr 1fr;
            gap: 20px;
        }

        .card {
            background: rgba(255,255,255,0.03);
            border-radius: 16px;
            padding: 18px;
            margin-bottom: 15px;
            border: 1px solid rgba(255,255,255,0.05);
            transition: all 0.3s;
            backdrop-filter: blur(10px);
        }
        .card:hover {
            border-color: rgba(255,255,255,0.1);
            box-shadow: 0 5px 30px rgba(0,0,0,0.3);
        }
        .card-title {
            font-size: 15px;
            font-weight: 700;
            margin-bottom: 12px;
            display: flex;
            justify-content: space-between;
            align-items: center;
            color: #fff;
        }
        .card-title .badge {
            background: rgba(255,255,255,0.05);
            padding: 3px 12px;
            border-radius: 20px;
            font-size: 11px;
            color: #888;
            font-weight: 400;
        }
        .card-title .icon {
            font-size: 18px;
            margin-right: 8px;
        }

        .input-group {
            display: flex;
            gap: 8px;
            margin-bottom: 10px;
            flex-wrap: wrap;
        }
        .input-group input, .input-group select {
            flex: 1;
            padding: 10px 14px;
            border: 1px solid rgba(255,255,255,0.1);
            border-radius: 10px;
            background: rgba(0,0,0,0.3);
            color: #fff;
            font-size: 13px;
            min-width: 100px;
            transition: all 0.3s;
        }
        .input-group input:focus, .input-group select:focus {
            outline: none;
            border-color: #0088cc;
            box-shadow: 0 0 20px rgba(0,136,204,0.1);
        }
        .input-group input::placeholder { color: #555; }

        .btn {
            padding: 10px 20px;
            border: none;
            border-radius: 10px;
            font-weight: 600;
            cursor: pointer;
            font-size: 13px;
            transition: all 0.3s;
            white-space: nowrap;
        }
        .btn-primary { background: linear-gradient(135deg, #0088cc, #0055aa); color: #fff; }
        .btn-primary:hover { transform: translateY(-2px); box-shadow: 0 5px 20px rgba(0,136,204,0.3); }
        .btn-success { background: linear-gradient(135deg, #25D366, #1a8a4a); color: #fff; }
        .btn-success:hover { transform: translateY(-2px); box-shadow: 0 5px 20px rgba(37,211,102,0.3); }
        .btn-danger { background: linear-gradient(135deg, #ff4444, #cc0000); color: #fff; }
        .btn-danger:hover { transform: translateY(-2px); box-shadow: 0 5px 20px rgba(255,68,68,0.3); }
        .btn-warning { background: linear-gradient(135deg, #ffaa00, #cc8800); color: #000; }
        .btn-warning:hover { transform: translateY(-2px); box-shadow: 0 5px 20px rgba(255,170,0,0.3); }
        .btn-secondary { background: rgba(255,255,255,0.05); color: #fff; }
        .btn-secondary:hover { background: rgba(255,255,255,0.1); }
        .btn-sm { padding: 5px 12px; font-size: 11px; }
        .btn-block { width: 100%; padding: 14px; font-size: 16px; }
        .btn-start { background: linear-gradient(135deg, #25D366, #1a8a4a); color: #fff; }
        .btn-start:hover { transform: translateY(-2px); box-shadow: 0 5px 30px rgba(37,211,102,0.4); }
        .btn-stop { background: linear-gradient(135deg, #ff4444, #cc0000); color: #fff; }
        .btn-stop:hover { transform: translateY(-2px); box-shadow: 0 5px 30px rgba(255,68,68,0.4); }

        .list-container {
            max-height: 200px;
            overflow-y: auto;
            display: flex;
            flex-direction: column;
            gap: 6px;
        }
        .list-container::-webkit-scrollbar { width: 4px; }
        .list-container::-webkit-scrollbar-track { background: rgba(255,255,255,0.05); border-radius: 2px; }
        .list-container::-webkit-scrollbar-thumb { background: #0088cc; border-radius: 2px; }

        .item {
            display: flex;
            justify-content: space-between;
            align-items: center;
            background: rgba(0,0,0,0.2);
            padding: 8px 12px;
            border-radius: 8px;
            border-left: 3px solid #0088cc;
            flex-wrap: wrap;
            gap: 4px;
            cursor: pointer;
            transition: all 0.3s;
        }
        .item:hover { background: rgba(255,255,255,0.05); }
        .item .name { font-size: 13px; font-weight: 500; }
        .item .id { font-size: 10px; color: #555; }
        .item .status {
            font-size: 10px;
            padding: 2px 10px;
            border-radius: 10px;
        }
        .item .status.active { background: rgba(37,211,102,0.2); color: #25D366; }
        .item .status.inactive { background: rgba(255,68,68,0.2); color: #ff4444; }
        .item .status.connecting { background: rgba(255,170,0,0.2); color: #ffaa00; }
        .item .type {
            font-size: 10px;
            padding: 2px 8px;
            border-radius: 10px;
        }
        .item .type.telegram { background: rgba(0,136,204,0.2); color: #0088cc; }
        .item .type.whatsapp { background: rgba(37,211,102,0.2); color: #25D366; }
        .item .type.bot { background: rgba(255,170,0,0.2); color: #ffaa00; }
        .item.selected {
            background: rgba(0,136,204,0.15);
            border-left-color: #25D366;
            border-left-width: 4px;
        }
        .item .actions { display: flex; gap: 4px; flex-wrap: wrap; }

        .msg-area textarea {
            width: 100%;
            min-height: 180px;
            padding: 12px;
            background: rgba(0,0,0,0.3);
            border: 1px solid rgba(255,255,255,0.1);
            border-radius: 10px;
            color: #fff;
            font-size: 13px;
            resize: vertical;
            font-family: inherit;
            line-height: 1.8;
            transition: all 0.3s;
        }
        .msg-area textarea:focus { outline: none; border-color: #0088cc; }

        .speed-control {
            display: flex;
            align-items: center;
            gap: 15px;
            margin: 10px 0;
        }
        .speed-control input[type="range"] {
            flex: 1;
            -webkit-appearance: none;
            height: 4px;
            background: rgba(255,255,255,0.1);
            border-radius: 2px;
            outline: none;
        }
        .speed-control input[type="range"]::-webkit-slider-thumb {
            -webkit-appearance: none;
            width: 18px;
            height: 18px;
            background: linear-gradient(135deg, #0088cc, #25D366);
            border-radius: 50%;
            cursor: pointer;
            box-shadow: 0 0 20px rgba(0,136,204,0.3);
        }
        .speed-control .speed-value {
            min-width: 70px;
            text-align: center;
            font-size: 16px;
            font-weight: 700;
            background: linear-gradient(135deg, #0088cc, #25D366);
            -webkit-background-clip: text;
            -webkit-text-fill-color: transparent;
        }

        .toggle-group {
            display: flex;
            align-items: center;
            gap: 12px;
            margin: 8px 0;
            padding: 10px 15px;
            background: rgba(0,0,0,0.2);
            border-radius: 10px;
        }
        .toggle-group input[type="checkbox"] {
            width: 44px;
            height: 24px;
            -webkit-appearance: none;
            background: rgba(255,255,255,0.1);
            border-radius: 12px;
            position: relative;
            cursor: pointer;
            transition: all 0.3s;
            flex-shrink: 0;
        }
        .toggle-group input[type="checkbox"]:checked {
            background: linear-gradient(135deg, #0088cc, #25D366);
        }
        .toggle-group input[type="checkbox"]::before {
            content: '';
            position: absolute;
            width: 18px;
            height: 18px;
            background: #fff;
            border-radius: 50%;
            top: 3px;
            left: 3px;
            transition: all 0.3s;
            box-shadow: 0 2px 10px rgba(0,0,0,0.3);
        }
        .toggle-group input[type="checkbox"]:checked::before {
            left: 23px;
        }
        .toggle-group .label {
            font-size: 13px;
            color: #888;
        }
        .toggle-group .label.active { color: #25D366; }

        .log-area {
            background: rgba(0,0,0,0.4);
            border-radius: 10px;
            padding: 12px;
            max-height: 160px;
            overflow-y: auto;
            font-family: 'Consolas', monospace;
            font-size: 11px;
            line-height: 1.8;
            margin-top: 10px;
            border: 1px solid rgba(255,255,255,0.05);
        }
        .log-area .log-success { color: #25D366; }
        .log-area .log-error { color: #ff4444; }
        .log-area .log-info { color: #00bcd4; }
        .log-area .log-warning { color: #ffaa00; }
        .log-area .log-special { color: #ff0066; font-weight: bold; }
        .log-area .log-qr { color: #ffaa00; font-weight: bold; }

        .stat-row {
            display: flex;
            justify-content: space-around;
            padding: 10px 0;
            background: rgba(0,0,0,0.2);
            border-radius: 10px;
            margin-top: 10px;
            flex-wrap: wrap;
            gap: 10px;
        }
        .stat-item {
            text-align: center;
        }
        .stat-item .num {
            font-size: 22px;
            font-weight: 700;
            background: linear-gradient(135deg, #0088cc, #25D366);
            -webkit-background-clip: text;
            -webkit-text-fill-color: transparent;
        }
        .stat-item .label {
            font-size: 10px;
            color: #555;
            margin-top: 2px;
        }

        .qr-container {
            background: rgba(0,0,0,0.4);
            padding: 25px;
            border-radius: 16px;
            text-align: center;
            margin: 10px 0;
            border: 2px solid #25D366;
            display: none;
            position: relative;
            box-shadow: 0 0 60px rgba(37,211,102,0.1);
        }
        .qr-container.active {
            display: block;
            animation: glowPulse 2s ease-in-out infinite;
        }
        @keyframes glowPulse {
            0%, 100% { border-color: #25D366; box-shadow: 0 0 30px rgba(37,211,102,0.1); }
            50% { border-color: #1da851; box-shadow: 0 0 60px rgba(37,211,102,0.3); }
        }
        .qr-container .qr-header {
            color: #25D366;
            font-size: 18px;
            font-weight: 700;
        }
        .qr-container #qrCodeDisplay img {
            max-width: 250px;
            height: auto;
            background: #fff;
            padding: 15px;
            border-radius: 12px;
            margin: 10px 0;
        }
        .qr-container .qr-text {
            color: #888;
            font-size: 13px;
        }

        .filter-group {
            display: flex;
            gap: 6px;
            margin-bottom: 10px;
            flex-wrap: wrap;
        }
        .filter-group .filter-btn {
            padding: 4px 14px;
            border-radius: 14px;
            border: 1px solid rgba(255,255,255,0.1);
            background: transparent;
            color: #888;
            cursor: pointer;
            font-size: 11px;
            transition: all 0.3s;
        }
        .filter-group .filter-btn:hover {
            border-color: #0088cc;
            color: #fff;
        }
        .filter-group .filter-btn.active {
            background: linear-gradient(135deg, #0088cc, #25D366);
            border-color: transparent;
            color: #fff;
        }

        .search-box {
            padding: 8px 14px;
            border: 1px solid rgba(255,255,255,0.1);
            border-radius: 10px;
            background: rgba(0,0,0,0.3);
            color: #fff;
            font-size: 13px;
            width: 100%;
            margin-bottom: 10px;
            transition: all 0.3s;
        }
        .search-box:focus { outline: none; border-color: #0088cc; }

        .platform-tab {
            display: flex;
            gap: 10px;
            margin-bottom: 15px;
        }
        .platform-tab .tab {
            padding: 8px 20px;
            border-radius: 10px;
            border: 1px solid rgba(255,255,255,0.1);
            background: transparent;
            color: #888;
            cursor: pointer;
            transition: all 0.3s;
            font-weight: 600;
        }
        .platform-tab .tab:hover {
            border-color: #0088cc;
            color: #fff;
        }
        .platform-tab .tab.active {
            background: linear-gradient(135deg, #0088cc, #25D366);
            border-color: transparent;
            color: #fff;
        }

        .selected-info {
            padding: 8px 14px;
            background: rgba(0,136,204,0.1);
            border-radius: 8px;
            margin-top: 8px;
            font-size: 12px;
            color: #00bcd4;
            border: 1px solid rgba(0,136,204,0.1);
        }

        @media (max-width: 768px) {
            .grid-2, .grid-3 { grid-template-columns: 1fr; }
            .container { padding: 12px; }
            .header h1 { font-size: 20px; }
        }
    </style>
</head>
<body>
    <div class="container">
        <!-- HEADER -->
        <div class="header">
            <div>
                <h1>🚀 Multi Sender Pro</h1>
                <div class="subtitle">Telegram & WhatsApp • Kalıcı Oturum</div>
            </div>
            <div class="status-badge">
                <span class="status-dot offline" id="statusDot"></span>
                <span class="status-text" id="statusText">Bağlantı yok</span>
            </div>
        </div>

        <!-- PLATFORM TABS -->
        <div class="platform-tab">
            <button class="tab active" data-platform="all" onclick="switchPlatform('all')">🌐 Tümü</button>
            <button class="tab" data-platform="telegram" onclick="switchPlatform('telegram')">✈️ Telegram</button>
            <button class="tab" data-platform="whatsapp" onclick="switchPlatform('whatsapp')">💬 WhatsApp</button>
        </div>

        <!-- QR KOD -->
        <div class="qr-container" id="qrContainer">
            <div class="qr-header">📱 QR Kod ile Giriş Yapın</div>
            <div id="qrCodeDisplay">QR Kod burada görünecek</div>
            <div class="qr-text">📲 WhatsApp uygulamasından QR kodu tarayın</div>
        </div>

        <!-- GRID -->
        <div class="grid-3">
            <!-- SOL: HESAPLAR -->
            <div>
                <!-- TELEGRAM HESAP -->
                <div class="card" id="telegramCard">
                    <div class="card-title">
                        <span><span class="icon">✈️</span>Telegram Hesaplar</span>
                        <span class="badge" id="tgCount">0</span>
                    </div>
                    <div class="input-group">
                        <input type="text" id="tgPhone" placeholder="Telefon (905551234567)">
                        <input type="text" id="tgName" placeholder="Hesap Adı">
                        <button class="btn btn-primary" onclick="addTelegram()">➕ Ekle</button>
                    </div>
                    <div class="list-container" id="telegramList">
                        <div style="color:#555; text-align:center; padding:15px; font-size:13px;">Henüz hesap yok</div>
                    </div>
                </div>

                <!-- WHATSAPP HESAP -->
                <div class="card" id="whatsappCard">
                    <div class="card-title">
                        <span><span class="icon">💬</span>WhatsApp Hesaplar</span>
                        <span class="badge" id="waCount">0</span>
                    </div>
                    <div class="input-group">
                        <select id="waType">
                            <option value="whatsapp">WhatsApp</option>
                            <option value="business">WhatsApp Business</option>
                        </select>
                        <input type="text" id="waName" placeholder="Hesap Adı">
                        <button class="btn btn-success" onclick="addWhatsApp()">➕ Ekle</button>
                    </div>
                    <div class="list-container" id="whatsappList">
                        <div style="color:#555; text-align:center; padding:15px; font-size:13px;">Henüz hesap yok</div>
                    </div>
                </div>

                <!-- TELEGRAM BOTLAR -->
                <div class="card" id="botCard">
                    <div class="card-title">
                        <span><span class="icon">🤖</span>Telegram Botlar</span>
                        <span class="badge" id="botCount">0</span>
                    </div>
                    <div class="input-group">
                        <input type="text" id="botToken" placeholder="Bot Token">
                        <input type="text" id="botName" placeholder="Bot Adı">
                        <button class="btn btn-warning" onclick="addBot()">➕ Ekle</button>
                    </div>
                    <div class="list-container" id="botList">
                        <div style="color:#555; text-align:center; padding:15px; font-size:13px;">Henüz bot yok</div>
                    </div>
                </div>
            </div>

            <!-- ORTA: CHAT LİSTESİ -->
            <div>
                <div class="card">
                    <div class="card-title">
                        <span><span class="icon">💬</span>Sohbetler</span>
                        <span class="badge" id="chatCount">0</span>
                    </div>
                    <div class="filter-group">
                        <button class="filter-btn active" data-filter="all" onclick="filterChats('all')">🔵 Tümü</button>
                        <button class="filter-btn" data-filter="telegram" onclick="filterChats('telegram')">✈️ Telegram</button>
                        <button class="filter-btn" data-filter="whatsapp" onclick="filterChats('whatsapp')">💬 WhatsApp</button>
                        <button class="filter-btn" data-filter="selected" onclick="filterChats('selected')">✅ Seçili</button>
                    </div>
                    <input class="search-box" id="chatSearch" placeholder="🔍 Sohbet ara..." oninput="searchChats()">
                    <div class="list-container" id="chatList">
                        <div style="color:#555; text-align:center; padding:15px; font-size:13px;">
                            🔄 Hesap bağlanınca sohbetler gelecek
                        </div>
                    </div>
                    <div class="selected-info" id="selectedInfo">📌 Seçili sohbet yok</div>
                </div>
            </div>

            <!-- SAĞ: MESAJLAR & AYARLAR -->
            <div>
                <!-- MESAJLAR -->
                <div class="card">
                    <div class="card-title">
                        <span><span class="icon">📝</span>Mesajlar</span>
                        <span class="badge" id="msgCount">0</span>
                    </div>
                    <div class="msg-area">
                        <textarea id="messageInput" placeholder="Mesajlarınızı alt alta yazın..."></textarea>
                    </div>
                    <div class="input-group" style="margin-top:10px;">
                        <button class="btn btn-success btn-sm" onclick="saveMessages()">💾 Kaydet</button>
                        <button class="btn btn-danger btn-sm" onclick="clearMessages()">🗑️ Temizle</button>
                    </div>
                </div>

                <!-- AYARLAR -->
                <div class="card">
                    <div class="card-title">⚙️ Ayarlar</div>
                    
                    <div class="input-group">
                        <span style="color:#888;font-size:13px;align-self:center;">Prefix:</span>
                        <input type="text" id="prefixInput" value="@" style="flex:0.3;">
                        <span style="color:#555;font-size:12px;align-self:center;">@ ile isim etiketi</span>
                    </div>

                    <div class="speed-control">
                        <span style="font-size:12px; color:#888;">Yavaş</span>
                        <input type="range" id="speedRange" min="500" max="10000" step="100" value="3000">
                        <span style="font-size:12px; color:#888;">Hızlı</span>
                        <span class="speed-value" id="speedDisplay">3000ms</span>
                    </div>

                    <div class="toggle-group">
                        <input type="checkbox" id="loopToggle" checked>
                        <span class="label active" id="loopLabel">🔁 Kalıcı Sonsuz Döngü</span>
                    </div>
                </div>

                <!-- KONTROL -->
                <div class="card">
                    <div class="card-title">🎮 Kontrol</div>
                    <div style="display:flex; gap:8px;">
                        <button class="btn btn-start btn-block" id="startBtn" onclick="startSending()">▶ BAŞLAT</button>
                        <button class="btn btn-stop btn-block" id="stopBtn" style="display:none;" onclick="stopSending()">⏹ DURDUR</button>
                    </div>
                    <div style="margin-top:10px; display:flex; gap:8px; flex-wrap:wrap;">
                        <button class="btn btn-secondary btn-sm" onclick="clearLog()">🧹 Log Temizle</button>
                        <span id="loopStatus" style="font-size:12px; color:#ff0066; align-self:center; font-weight:bold;"></span>
                    </div>
                    <div class="stat-row">
                        <div class="stat-item">
                            <div class="num" id="statSent">0</div>
                            <div class="label">Gönderilen</div>
                        </div>
                        <div class="stat-item">
                            <div class="num" id="statLoop">0</div>
                            <div class="label">Döngü</div>
                        </div>
                        <div class="stat-item">
                            <div class="num" id="statChats">0</div>
                            <div class="label">Sohbet</div>
                        </div>
                    </div>
                </div>
            </div>
        </div>

        <!-- LOG -->
        <div class="card">
            <div class="card-title">📋 Log</div>
            <div class="log-area" id="logArea">
                <div class="log-info">🔄 Sistem başlatıldı...</div>
                <div class="log-qr">📱 Hesap ekleyin, sohbetler otomatik gelecek!</div>
            </div>
        </div>
    </div>

    <script src="/socket.io/socket.io.js"></script>
    <script>
        const socket = io();
        let allChats = [];
        let selectedChats = [];
        let currentFilter = 'all';
        let isLooping = true;
        let totalSent = 0;
        let loopCount = 0;
        let currentPlatform = 'all';

        // ==================== SOCKET EVENTS ====================
        socket.on('connect', () => {
            addLog('✅ Bağlantı kuruldu', 'success');
            updateStatus('online');
        });
        socket.on('disconnect', () => {
            addLog('❌ Bağlantı kesildi', 'error');
            updateStatus('offline');
        });

        // HESAPLAR
        socket.on('telegramClients', (list) => {
            renderTelegram(list);
            document.getElementById('tgCount').textContent = list.length;
        });
        socket.on('whatsappClients', (list) => {
            renderWhatsApp(list);
            document.getElementById('waCount').textContent = list.length;
        });
        socket.on('bots', (list) => {
            renderBots(list);
            document.getElementById('botCount').textContent = list.length;
        });

        // CHATLER
        socket.on('chats', (chats) => {
            allChats = chats;
            renderChats(allChats);
            document.getElementById('chatCount').textContent = allChats.length;
            document.getElementById('statChats').textContent = allChats.length;
            addLog('💬 ' + allChats.length + ' sohbet yüklendi!', 'success');
            updateSelectedInfo();
        });

        // MESAJLAR
        socket.on('messages', (msgs) => {
            if (msgs && msgs.length > 0) {
                document.getElementById('messageInput').value = msgs.map(m => m.text).join('\\n');
                document.getElementById('msgCount').textContent = msgs.length;
            }
        });
        socket.on('messagesCleared', () => {
            document.getElementById('messageInput').value = '';
            document.getElementById('msgCount').textContent = '0';
            addLog('🗑️ Mesajlar temizlendi', 'warning');
        });

        // QR KOD
        socket.on('qrCode', (data) => {
            const container = document.getElementById('qrContainer');
            container.classList.add('active');
            document.getElementById('qrCodeDisplay').innerHTML = data.qr;
            addLog('📱 QR kod - ' + data.clientName, 'qr');
        });
        socket.on('qrHidden', () => {
            document.getElementById('qrContainer').classList.remove('active');
        });

        // GÖNDERİM
        socket.on('sendingStarted', () => {
            document.getElementById('startBtn').style.display = 'none';
            document.getElementById('stopBtn').style.display = 'block';
            updateStatus('sending');
            addLog('🚀 Gönderim başladı!', 'special');
        });
        socket.on('sendProgress', (data) => {
            if (data.current % 5 === 0 || data.current === data.total) {
                addLog('📤 ' + data.target + ' → ' + data.current + '/' + data.total, 'info');
            }
        });
        socket.on('messageSent', (data) => {
            totalSent++;
            document.getElementById('statSent').textContent = totalSent;
        });
        socket.on('sendError', (data) => {
            addLog('❌ ' + data.target + ' → ' + data.error, 'error');
        });
        socket.on('sendingComplete', (data) => {
            loopCount++;
            document.getElementById('statLoop').textContent = loopCount;
            addLog('✅ Döngü #' + loopCount + ' tamamlandı!', 'success');
        });
        socket.on('sendingStopped', () => {
            isLooping = false;
            document.getElementById('loopToggle').checked = false;
            document.getElementById('loopLabel').textContent = '🔁 Sonsuz Döngü';
            document.getElementById('loopLabel').className = 'label';
            document.getElementById('startBtn').style.display = 'block';
            document.getElementById('stopBtn').style.display = 'none';
            updateStatus('online');
            addLog('⏹️ Gönderim durduruldu', 'warning');
        });
        socket.on('logCleared', () => {
            document.getElementById('logArea').innerHTML = '';
            addLog('🧹 Log temizlendi', 'info');
        });
        socket.on('error', (err) => {
            addLog('❌ ' + err, 'error');
        });

        // ==================== FONKSİYONLAR ====================
        // TELEGRAM
        function addTelegram() {
            const phone = document.getElementById('tgPhone').value.trim();
            const name = document.getElementById('tgName').value.trim() || 'Telegram-' + Date.now();
            if (!phone) { alert('Telefon girin!'); return; }
            socket.emit('addTelegram', { phone, name });
            document.getElementById('tgPhone').value = '';
            document.getElementById('tgName').value = '';
        }

        function removeTelegram(id) {
            if (confirm('Hesap silinsin?')) socket.emit('removeTelegram', id);
        }

        function renderTelegram(list) {
            const el = document.getElementById('telegramList');
            if (!list || list.length === 0) {
                el.innerHTML = '<div style="color:#555; text-align:center; padding:15px; font-size:13px;">Henüz hesap yok</div>';
                return;
            }
            el.innerHTML = list.map(c => 
                '<div class="item">' +
                    '<div>' +
                        '<span class="name">' + c.name + '</span>' +
                        '<span class="type telegram">✈️ Telegram</span>' +
                        '<span class="status ' + (c.connected ? 'active' : 'inactive') + '">' +
                            (c.connected ? '● Bağlı' : '● Bağlı değil') +
                        '</span>' +
                    '</div>' +
                    '<div class="actions">' +
                        '<button class="btn btn-danger btn-sm" onclick="removeTelegram(\\'' + c.id + '\\')">✕</button>' +
                    '</div>' +
                '</div>'
            ).join('');
        }

        // WHATSAPP
        function addWhatsApp() {
            const type = document.getElementById('waType').value;
            const name = document.getElementById('waName').value.trim() || 'WhatsApp-' + Date.now();
            if (!name) { alert('Hesap adı girin!'); return; }
            socket.emit('addWhatsApp', { type, name });
            document.getElementById('waName').value = '';
        }

        function removeWhatsApp(id) {
            if (confirm('Hesap silinsin?')) socket.emit('removeWhatsApp', id);
        }

        function renderWhatsApp(list) {
            const el = document.getElementById('whatsappList');
            if (!list || list.length === 0) {
                el.innerHTML = '<div style="color:#555; text-align:center; padding:15px; font-size:13px;">Henüz hesap yok</div>';
                return;
            }
            el.innerHTML = list.map(c => 
                '<div class="item">' +
                    '<div>' +
                        '<span class="name">' + c.name + '</span>' +
                        '<span class="type whatsapp">💬 WhatsApp</span>' +
                        '<span class="status ' + (c.connected ? 'active' : 'inactive') + '">' +
                            (c.connected ? '● Bağlı' : '● Bağlı değil') +
                        '</span>' +
                    '</div>' +
                    '<div class="actions">' +
                        '<button class="btn btn-danger btn-sm" onclick="removeWhatsApp(\\'' + c.id + '\\')">✕</button>' +
                    '</div>' +
                '</div>'
            ).join('');
        }

        // BOTLAR
        function addBot() {
            const token = document.getElementById('botToken').value.trim();
            const name = document.getElementById('botName').value.trim() || 'Bot-' + Date.now();
            if (!token) { alert('Bot Token girin!'); return; }
            socket.emit('addBot', { token, name });
            document.getElementById('botToken').value = '';
            document.getElementById('botName').value = '';
        }

        function removeBot(id) {
            if (confirm('Bot silinsin?')) socket.emit('removeBot', id);
        }

        function toggleBot(id) {
            socket.emit('toggleBot', id);
        }

        function renderBots(list) {
            const el = document.getElementById('botList');
            if (!list || list.length === 0) {
                el.innerHTML = '<div style="color:#555; text-align:center; padding:15px; font-size:13px;">Henüz bot yok</div>';
                return;
            }
            el.innerHTML = list.map(b => 
                '<div class="item">' +
                    '<div>' +
                        '<span class="name">' + (b.name || b.username) + '</span>' +
                        '<span class="type bot">🤖 Bot</span>' +
                        '<span class="status ' + (b.isRunning ? 'active' : 'inactive') + '">' +
                            (b.isRunning ? '● Çalışıyor' : '● Durduruldu') +
                        '</span>' +
                    '</div>' +
                    '<div class="actions">' +
                        '<button class="btn ' + (b.isRunning ? 'btn-warning' : 'btn-success') + ' btn-sm" onclick="toggleBot(\\'' + b.id + '\\')">' +
                            (b.isRunning ? '⏸' : '▶') +
                        '</button>' +
                        '<button class="btn btn-danger btn-sm" onclick="removeBot(\\'' + b.id + '\\')">✕</button>' +
                    '</div>' +
                '</div>'
            ).join('');
        }

        // CHATLAR
        function renderChats(chats) {
            const el = document.getElementById('chatList');
            if (!chats || chats.length === 0) {
                el.innerHTML = '<div style="color:#555; text-align:center; padding:15px; font-size:13px;">Henüz sohbet yok</div>';
                return;
            }

            let filtered = chats;
            if (currentFilter === 'telegram') {
                filtered = chats.filter(c => c.platform === 'telegram');
            } else if (currentFilter === 'whatsapp') {
                filtered = chats.filter(c => c.platform === 'whatsapp');
            } else if (currentFilter === 'selected') {
                filtered = chats.filter(c => selectedChats.includes(c.id));
            }

            const search = document.getElementById('chatSearch').value.toLowerCase();
            if (search) {
                filtered = filtered.filter(c => c.name.toLowerCase().includes(search) || c.id.includes(search));
            }

            if (filtered.length === 0) {
                el.innerHTML = '<div style="color:#555; text-align:center; padding:15px; font-size:13px;">Sohbet bulunamadı</div>';
                return;
            }

            el.innerHTML = filtered.map(chat => 
                '<div class="item ' + (selectedChats.includes(chat.id) ? 'selected' : '') + '" data-id="' + chat.id + '" onclick="toggleChat(\\'' + chat.id + '\\')">' +
                    '<div>' +
                        '<span class="name">' + chat.name + '</span>' +
                        '<span class="type ' + chat.platform + '">' + (chat.platform === 'telegram' ? '✈️ TG' : '💬 WA') + '</span>' +
                        (chat.unreadCount > 0 ? '<span style="color:#ffaa00;font-size:10px;">📩 ' + chat.unreadCount + '</span>' : '') +
                    '</div>' +
                    '<div class="actions">' +
                        '<button class="btn btn-primary btn-sm" onclick="event.stopPropagation(); sendTest(\\'' + chat.id + '\\')">📤</button>' +
                    '</div>' +
                '</div>'
            ).join('');
        }

        function toggleChat(id) {
            const idx = selectedChats.indexOf(id);
            if (idx > -1) selectedChats.splice(idx, 1);
            else selectedChats.push(id);
            socket.emit('selectChats', selectedChats);
            renderChats(allChats);
            updateSelectedInfo();
        }

        function updateSelectedInfo() {
            const el = document.getElementById('selectedInfo');
            if (selectedChats.length === 0) {
                el.textContent = '📌 Seçili sohbet yok';
            } else {
                const names = allChats.filter(c => selectedChats.includes(c.id)).map(c => c.name);
                el.textContent = '📌 Seçili: ' + names.join(', ');
            }
        }

        function filterChats(filter) {
            currentFilter = filter;
            document.querySelectorAll('.filter-btn').forEach(btn => {
                btn.classList.toggle('active', btn.dataset.filter === filter);
            });
            renderChats(allChats);
        }

        function searchChats() {
            renderChats(allChats);
        }

        function sendTest(chatId) {
            const msg = document.getElementById('messageInput').value.split('\n')[0] || 'Test mesajı';
            socket.emit('sendTest', { chatId, message: msg });
            addLog('📤 Test mesajı: ' + chatId, 'info');
        }

        // MESAJLAR
        function saveMessages() {
            const text = document.getElementById('messageInput').value;
            if (!text.trim()) { alert('Mesaj girin!'); return; }
            socket.emit('addMessages', { texts: text });
            addLog('💾 Mesajlar kaydedildi', 'success');
        }

        function clearMessages() {
            if (confirm('Tüm mesajlar silinsin?')) socket.emit('clearMessages');
        }

        // GÖNDERİM
        function startSending() {
            if (selectedChats.length === 0) {
                alert('En az bir sohbet seçin!');
                return;
            }

            // Aktif hesapları bul
            const clients = [];
            document.querySelectorAll('.item .status.active').forEach(el => {
                const parent = el.closest('.item');
                if (parent) {
                    const nameEl = parent.querySelector('.name');
                    const typeEl = parent.querySelector('.type');
                    if (nameEl && typeEl) {
                        clients.push({
                            name: nameEl.textContent,
                            platform: typeEl.textContent.includes('TG') ? 'telegram' : 
                                     typeEl.textContent.includes('WA') ? 'whatsapp' : 'bot'
                        });
                    }
                }
            });

            if (clients.length === 0) {
                alert('Aktif hesap yok!');
                return;
            }

            isLooping = document.getElementById('loopToggle').checked;
            const speed = parseInt(document.getElementById('speedRange').value);
            const prefix = document.getElementById('prefixInput').value || '@';

            socket.emit('startSending', {
                chatIds: selectedChats,
                clients: clients,
                speed: speed,
                loop: isLooping,
                prefix: prefix
            });

            if (isLooping) {
                document.getElementById('loopLabel').textContent = '🔁 Kalıcı Döngü 🟢 AKTİF';
                document.getElementById('loopLabel').className = 'label active';
                document.getElementById('loopStatus').textContent = '🔄 KALICI DÖNGÜ AKTİF';
                updateStatus('always');
            }
        }

        function stopSending() {
            isLooping = false;
            document.getElementById('loopToggle').checked = false;
            document.getElementById('loopLabel').textContent = '🔁 Sonsuz Döngü';
            document.getElementById('loopLabel').className = 'label';
            document.getElementById('loopStatus').textContent = '';
            socket.emit('stopSending');
        }

        function clearLog() {
            socket.emit('clearLog');
        }

        function switchPlatform(platform) {
            currentPlatform = platform;
            document.querySelectorAll('.platform-tab .tab').forEach(t => {
                t.classList.toggle('active', t.dataset.platform === platform);
            });
            
            document.getElementById('telegramCard').style.display = 
                (platform === 'all' || platform === 'telegram') ? 'block' : 'none';
            document.getElementById('whatsappCard').style.display = 
                (platform === 'all' || platform === 'whatsapp') ? 'block' : 'none';
            document.getElementById('botCard').style.display = 
                (platform === 'all' || platform === 'telegram') ? 'block' : 'none';
        }

        // Speed slider
        document.getElementById('speedRange').addEventListener('input', function() {
            document.getElementById('speedDisplay').textContent = this.value + 'ms';
        });

        // Loop toggle
        document.getElementById('loopToggle').addEventListener('change', function() {
            const label = document.getElementById('loopLabel');
            if (this.checked) {
                label.textContent = '🔁 Kalıcı Döngü 🟢 AKTİF';
                label.className = 'label active';
                document.getElementById('loopStatus').textContent = '🔄 KALICI DÖNGÜ AKTİF';
                updateStatus('always');
            } else {
                label.textContent = '🔁 Sonsuz Döngü';
                label.className = 'label';
                document.getElementById('loopStatus').textContent = '';
                updateStatus('online');
            }
        });

        function updateStatus(status) {
            const dot = document.getElementById('statusDot');
            const text = document.getElementById('statusText');
            dot.className = 'status-dot';
            if (status === 'online') { dot.classList.add('online'); text.textContent = 'Çevrimiçi'; }
            else if (status === 'offline') { dot.classList.add('offline'); text.textContent = 'Bağlantı yok'; }
            else if (status === 'sending') { dot.classList.add('sending'); text.textContent = 'Gönderiyor...'; }
            else if (status === 'always') { dot.classList.add('always'); text.textContent = '⚡ KALICI GÖNDERİM'; }
        }

        function addLog(msg, type = 'info') {
            const el = document.getElementById('logArea');
            const colors = {
                success: 'log-success',
                error: 'log-error',
                info: 'log-info',
                warning: 'log-warning',
                special: 'log-special',
                qr: 'log-qr'
            };
            const time = new Date().toLocaleTimeString();
            const div = document.createElement('div');
            div.className = colors[type] || 'log-info';
            div.textContent = '[' + time + '] ' + msg;
            el.appendChild(div);
            el.scrollTop = el.scrollHeight;
            while (el.children.length > 200) el.removeChild(el.firstChild);
        }

        addLog('🚀 Multi Sender Pro başlatıldı', 'info');
        addLog('📱 Telegram ve WhatsApp hesapları ekleyin', 'qr');
    </script>
</body>
</html>`;

// ==================== ANA SAYFA ====================
app.get('/', (req, res) => res.send(HTML));

// ==================== DOSYA İŞLEMLERİ ====================
function loadJSON(file, def) {
    try {
        if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch (e) {}
    return def;
}
function saveJSON(file, data) {
    fs.writeFileSync(file, JSON.stringify(data, null, 2));
}

function loadConfig() {
    const cfg = loadJSON(CONFIG_FILE, {});
    Object.assign(config, cfg);
    return config;
}
function saveConfig() { saveJSON(CONFIG_FILE, config); }
function loadMessages() { messages = loadJSON(MESSAGES_FILE, []); return messages; }
function saveMessages() { saveJSON(MESSAGES_FILE, messages); }
function loadBots() { bots = loadJSON(BOTS_FILE, []); return bots; }
function saveBots() { saveJSON(BOTS_FILE, bots); }

// ==================== TELEGRAM CLIENT ====================
const tgSessions = loadJSON('./sessions/telegram_sessions.json', {});

function createTelegramClient(id, name, phone) {
    const sessionPath = path.join(TELEGRAM_SESSIONS, id + '.session');
    const sessionData = tgSessions[id]?.session || '';
    const session = new StringSession(sessionData);
    
    const client = new TelegramClient(session, API_ID, API_HASH, {
        connectionRetries: 5,
        timeout: 30,
    });

    client.start({
        phoneNumber: phone,
        password: async () => '',
        phoneCode: async () => {
            return new Promise((resolve) => {
                io.emit('tgCodeRequest', { id, name });
                const handler = (data) => {
                    if (data.id === id) {
                        io.off('tgCodeProvided', handler);
                        resolve(data.code);
                    }
                };
                io.on('tgCodeProvided', handler);
                setTimeout(() => {
                    io.off('tgCodeProvided', handler);
                    resolve('');
                }, 60000);
            });
        },
        onError: (err) => console.log('❌ TG Hata:', err.message),
    });

    client.then(async (c) => {
        const me = await c.getMe();
        tgSessions[id] = { session: c.session.save(), name, phone, connected: true };
        saveJSON('./sessions/telegram_sessions.json', tgSessions);
        io.emit('telegramClients', Object.values(tgSessions));
        io.emit('clientStatus', { id, name, platform: 'telegram', status: '✅ Bağlandı!' });
        
        // Chat'leri çek
        setTimeout(async () => {
            try {
                const dialogs = await c.getDialogs();
                const chats = [];
                for (const dialog of dialogs) {
                    if (dialog.isUser || dialog.isGroup || dialog.isChannel) {
                        chats.push({
                            id: dialog.id.toString(),
                            name: dialog.name || 'Bilinmeyen',
                            platform: 'telegram',
                            unreadCount: dialog.unreadCount || 0,
                            type: dialog.isGroup ? 'group' : 'dm'
                        });
                    }
                }
                io.emit('chats', chats);
            } catch (e) {}
        }, 3000);
    }).catch(err => {
        console.log('❌ TG Bağlantı hatası:', err.message);
        io.emit('clientStatus', { id, name, platform: 'telegram', status: '❌ Hata: ' + err.message });
    });

    return client;
}

// ==================== WHATSAPP CLIENT ====================
function createWhatsAppClient(id, name, type) {
    const sessionPath = path.join(WHATSAPP_SESSIONS, id);
    if (!fs.existsSync(sessionPath)) {
        fs.mkdirSync(sessionPath, { recursive: true });
    }

    const client = new WhatsAppClient({
        authStrategy: new LocalAuth({
            dataPath: sessionPath,
            clientId: id
        }),
        puppeteer: {
            headless: 'new',
            args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage']
        }
    });

    client.on('qr', (qr) => {
        const qrHtml = `<img src="${qr}" alt="QR Code" style="max-width:250px;"/>`;
        io.emit('qrCode', { clientId: id, clientName: name, qr: qrHtml });
    });

    client.on('ready', () => {
        console.log('✅ WA Bağlandı:', name);
        const waSessions = loadJSON('./sessions/whatsapp_sessions.json', {});
        waSessions[id] = { name, type, connected: true };
        saveJSON('./sessions/whatsapp_sessions.json', waSessions);
        io.emit('whatsappClients', Object.values(waSessions));
        io.emit('qrHidden');
        
        // Chat'leri çek
        setTimeout(async () => {
            try {
                const chats = await client.getChats();
                const chatList = [];
                for (const chat of chats) {
                    chatList.push({
                        id: chat.id._serialized,
                        name: chat.name || chat.id.user || 'Bilinmeyen',
                        platform: 'whatsapp',
                        unreadCount: chat.unreadCount || 0,
                        type: chat.isGroup ? 'group' : 'dm'
                    });
                }
                io.emit('chats', chatList);
            } catch (e) {}
        }, 3000);
    });

    client.on('disconnected', () => {
        const waSessions = loadJSON('./sessions/whatsapp_sessions.json', {});
        if (waSessions[id]) {
            waSessions[id].connected = false;
            saveJSON('./sessions/whatsapp_sessions.json', waSessions);
        }
        io.emit('whatsappClients', Object.values(waSessions));
    });

    return client;
}

// ==================== TELEGRAM BOT ====================
function startTelegramBot(token, botId) {
    try {
        const bot = new TelegramBot(token, { polling: true });
        telegramBots[botId] = bot;
        return bot;
    } catch (e) {
        return null;
    }
}

// ==================== SOCKET.IO ====================
io.on('connection', (socket) => {
    console.log('🔌 Bağlantı:', socket.id);
    
    // İlk veriler
    const waSessions = loadJSON('./sessions/whatsapp_sessions.json', {});
    const tgSessionsData = loadJSON('./sessions/telegram_sessions.json', {});
    socket.emit('whatsappClients', Object.values(waSessions));
    socket.emit('telegramClients', Object.values(tgSessionsData));
    socket.emit('bots', bots);
    socket.emit('messages', messages);
    socket.emit('stats', { totalSent, loopCount });

    // ========== TELEGRAM ==========
    socket.on('addTelegram', (data) => {
        const { phone, name } = data;
        const id = 'tg_' + Date.now();
        createTelegramClient(id, name, phone);
        socket.emit('telegramClients', Object.values(tgSessions));
    });

    socket.on('removeTelegram', (id) => {
        if (telegramClients[id]) {
            telegramClients[id].destroy();
            delete telegramClients[id];
        }
        delete tgSessions[id];
        saveJSON('./sessions/telegram_sessions.json', tgSessions);
        socket.emit('telegramClients', Object.values(tgSessions));
    });

    // ========== WHATSAPP ==========
    socket.on('addWhatsApp', (data) => {
        const { type, name } = data;
        const id = 'wa_' + Date.now();
        const client = createWhatsAppClient(id, name, type);
        whatsappClients[id] = client;
        client.initialize();
    });

    socket.on('removeWhatsApp', (id) => {
        if (whatsappClients[id]) {
            whatsappClients[id].destroy();
            delete whatsappClients[id];
        }
        const waSessions = loadJSON('./sessions/whatsapp_sessions.json', {});
        delete waSessions[id];
        saveJSON('./sessions/whatsapp_sessions.json', waSessions);
        socket.emit('whatsappClients', Object.values(waSessions));
    });

    // ========== BOTLAR ==========
    socket.on('addBot', (data) => {
        const { token, name } = data;
        const botId = 'bot_' + Date.now();
        const bot = startTelegramBot(token, botId);
        if (bot) {
            bots.push({ id: botId, token, name, isRunning: true });
            saveBots();
            socket.emit('bots', bots);
        } else {
            socket.emit('error', 'Geçersiz token!');
        }
    });

    socket.on('removeBot', (id) => {
        if (telegramBots[id]) {
            telegramBots[id].stopPolling();
            delete telegramBots[id];
        }
        bots = bots.filter(b => b.id !== id);
        saveBots();
        socket.emit('bots', bots);
    });

    socket.on('toggleBot', (id) => {
        const bot = bots.find(b => b.id === id);
        if (!bot) return;
        if (bot.isRunning) {
            if (telegramBots[id]) {
                telegramBots[id].stopPolling();
                delete telegramBots[id];
            }
            bot.isRunning = false;
        } else {
            const b = startTelegramBot(bot.token, id);
            if (b) bot.isRunning = true;
        }
        saveBots();
        socket.emit('bots', bots);
    });

    // ========== MESAJLAR ==========
    socket.on('addMessages', (data) => {
        const texts = data.texts.split('\n').filter(t => t.trim());
        if (texts.length === 0) { socket.emit('error', 'Mesaj girin'); return; }
        texts.forEach(t => messages.push({ id: messages.length + 1, text: t.trim(), date: new Date().toISOString() }));
        saveMessages();
        socket.emit('messages', messages);
    });

    socket.on('clearMessages', () => {
        messages = [];
        saveMessages();
        socket.emit('messages', messages);
        socket.emit('messagesCleared');
    });

    socket.on('selectChats', (ids) => {
        config.selectedChats = ids;
        saveConfig();
    });

    // ========== TEST MESAJI ==========
    socket.on('sendTest', async (data) => {
        const { chatId, message } = data;
        // Hızlı test için ilk aktif client'ı bul
        const waSessions = loadJSON('./sessions/whatsapp_sessions.json', {});
        const waClient = Object.values(waSessions).find(s => s.connected);
        if (waClient && whatsappClients[waClient.id]) {
            try {
                await whatsappClients[waClient.id].sendMessage(chatId, message);
                socket.emit('messageSent', { chatId, message, target: 'Test', index: 1 });
                return;
            } catch (e) {}
        }
        socket.emit('error', 'Test gönderilemedi!');
    });

    // ========== GÖNDERİM ==========
    socket.on('startSending', async (data) => {
        if (isSending) {
            socket.emit('error', 'Zaten gönderiyor');
            return;
        }

        const { chatIds, clients, speed, loop, prefix } = data;
        if (!chatIds || chatIds.length === 0) { socket.emit('error', 'Sohbet seçin'); return; }
        if (messages.length === 0) { socket.emit('error', 'Mesaj yok'); return; }

        isSending = true;
        loopActive = loop !== false;
        const sendSpeed = speed || 3000;
        let loopCounter = 0;

        socket.emit('sendingStarted');

        const sendLoop = async () => {
            if (!isSending) {
                socket.emit('sendingStopped');
                return;
            }

            loopCounter++;
            let loopTotal = 0;

            for (const msg of messages) {
                if (!isSending) break;

                socket.emit('sendProgress', {
                    current: messages.indexOf(msg) + 1,
                    total: messages.length,
                    target: '📤 Gönderim'
                });

                for (const chatId of chatIds) {
                    if (!isSending) break;
                    
                    let finalText = msg.text;
                    const chat = allChats.find(c => c.id === chatId);
                    if (chat && prefix) {
                        finalText = prefix + chat.name + ' ' + msg.text;
                    }

                    try {
                        // Önce WhatsApp dene
                        const waSessions = loadJSON('./sessions/whatsapp_sessions.json', {});
                        const waClient = Object.values(waSessions).find(s => s.connected);
                        if (waClient && whatsappClients[waClient.id]) {
                            await whatsappClients[waClient.id].sendMessage(chatId, finalText);
                            totalSent++;
                            loopTotal++;
                            socket.emit('messageSent', {
                                chatId,
                                message: finalText,
                                target: '💬 WA',
                                index: messages.indexOf(msg) + 1
                            });
                        }

                        // Bot dene
                        const activeBots = bots.filter(b => b.isRunning && telegramBots[b.id]);
                        for (const bot of activeBots) {
                            try {
                                await telegramBots[bot.id].sendMessage(chatId, finalText);
                                totalSent++;
                                loopTotal++;
                                socket.emit('messageSent', {
                                    chatId,
                                    message: finalText,
                                    target: '🤖 ' + bot.name,
                                    index: messages.indexOf(msg) + 1
                                });
                            } catch (e) {}
                        }

                        // Telegram client dene
                        const tgSessionsData = loadJSON('./sessions/telegram_sessions.json', {});
                        const tgClient = Object.values(tgSessionsData).find(s => s.connected);
                        if (tgClient && telegramClients[tgClient.id]) {
                            await telegramClients[tgClient.id].sendMessage(chatId, finalText);
                            totalSent++;
                            loopTotal++;
                            socket.emit('messageSent', {
                                chatId,
                                message: finalText,
                                target: '✈️ TG',
                                index: messages.indexOf(msg) + 1
                            });
                        }

                    } catch (error) {
                        socket.emit('sendError', {
                            index: messages.indexOf(msg) + 1,
                            message: msg.text,
                            error: error.message,
                            target: '❌ Hata'
                        });
                    }

                    await new Promise(r => setTimeout(r, Math.min(sendSpeed, 1000)));
                }
            }

            loopCount++;
            socket.emit('stats', { totalSent, loopCount });
            socket.emit('sendingComplete', { total: loopTotal });

            if (loopActive && isSending) {
                await new Promise(r => setTimeout(r, sendSpeed));
                sendLoop();
            } else {
                isSending = false;
                socket.emit('sendingStopped');
            }
        };

        sendLoop();
    });

    socket.on('stopSending', () => {
        isSending = false;
        loopActive = false;
        socket.emit('sendingStopped');
    });

    socket.on('clearLog', () => {
        socket.emit('logCleared');
    });

    socket.on('disconnect', () => {
        console.log('🔌 Bağlantı koptu:', socket.id);
    });
});

// ==================== SUNUCU BAŞLAT ====================
loadConfig();
loadMessages();
loadBots();

// Mevcut botları başlat
bots.forEach(b => {
    if (b.isRunning) {
        const bot = startTelegramBot(b.token, b.id);
        if (!bot) b.isRunning = false;
    }
});
saveBots();

server.listen(PORT, () => {
    console.log('\n🚀 MULTI SENDER PRO BAŞLATILDI!');
    console.log('📍 http://localhost:' + PORT);
    console.log('✈️ Telegram + 💬 WhatsApp');
    console.log('💾 Kalıcı oturumlar: ./sessions/');
    console.log('📝 Mesajlar: ' + messages.length);
    console.log('🤖 Botlar: ' + bots.length);
    console.log('═'.repeat(50));
    console.log('\n📌 NASIL KULLANILIR:');
    console.log('1️⃣ Telegram hesap ekleyin (telefon + kod)');
    console.log('2️⃣ WhatsApp hesap ekleyin (QR kod)');
    console.log('3️⃣ Bot token ekleyin (isteğe bağlı)');
    console.log('4️⃣ Sohbetler OTOMATİK gelecek!');
    console.log('5️⃣ Göndermek istediklerinizi SEÇİN');
    console.log('6️⃣ Mesajları yazın ve BAŞLAT');
    console.log('═'.repeat(50));
});

process.on('SIGINT', async () => {
    console.log('\n🛑 Kapatılıyor...');
    isSending = false;
    for (const [id, client] of Object.entries(whatsappClients)) {
        try { await client.destroy(); } catch (e) {}
    }
    for (const [id, client] of Object.entries(telegramClients)) {
        try { await client.destroy(); } catch (e) {}
    }
    for (const [id, bot] of Object.entries(telegramBots)) {
        try { bot.stopPolling(); } catch (e) {}
    }
    process.exit(0);
});