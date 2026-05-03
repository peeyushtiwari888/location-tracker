const { startServer } = require('./server');
require('./kafka-consumers');

// Start the server since we are running index.js as the main entry point
startServer();
