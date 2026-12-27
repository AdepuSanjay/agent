import dotenv from 'dotenv';

dotenv.config();
process.env.MONGODB_URI = 'memory://local-development';
console.log('Using the in-process development database (data lasts for this server session).');

await import('./server.js');
