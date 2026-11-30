'use strict';
const http = require('node:http');
const handler = require('./handler.cjs');
const port = Number(process.env.MERIDIAN_PORT || 4178);
http.createServer(handler).listen(port, '127.0.0.1', () => console.log('Meridian HMS: http://127.0.0.1:' + port + '/'));
