const mongoose = require('mongoose');
const { setTimeout: delay } = require('node:timers/promises');

// Retry only initial connection failures. After connection the driver handles reconnects.
async function connectDB(uri, wait = delay) {
    if (!uri) {
        console.error('MONGODB_URI 설정이 필요합니다.');
        return;
    }

    let backoff = 2000;
    while (true) {
        try {
            await mongoose.connect(uri, { serverSelectionTimeoutMS: 10000 });
            console.log('MongoDB 연결 성공');
            return;
        } catch (error) {
            // Never print the connection string or driver error message.
            console.error('MongoDB 연결 실패', error.code || error.name, backoff / 1000, '초 후 재시도');
            await wait(backoff);
            backoff = Math.min(backoff * 2, 30000);
        }
    }
}

function requireDatabase(req, res, next) {
    if (mongoose.connection.readyState === 1) return next();
    res.set('Retry-After', '5').status(503).json({
        code: 'DATABASE_UNAVAILABLE',
        message: '데이터베이스 연결을 기다리고 있습니다.'
    });
}

module.exports = { connectDB, requireDatabase };
