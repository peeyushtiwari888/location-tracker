const { Kafka } = require('kafkajs');
const { io } = require('./server');
require('dotenv').config();

const kafka = new Kafka({
  clientId: 'location-tracker-consumers',
  brokers: [process.env.KAFKA_BROKER || 'localhost:9092'],
});

// Consumer Group 1: Broadcaster
// This consumer is responsible for fanning out the events to all connected clients.
const broadcasterConsumer = kafka.consumer({ groupId: 'socket-broadcaster-group' });

// Consumer Group 2: DB Processor
// This consumer processes the events for persistence, logging, or analytics.
// It runs independently of the sockets, meaning heavy DB writes won't slow down the real-time map.
const dbConsumer = kafka.consumer({ groupId: 'db-processor-group' });

async function startConsumers() {
  try {
    await broadcasterConsumer.connect();
    await broadcasterConsumer.subscribe({ topic: 'location-updates', fromBeginning: false });

    await broadcasterConsumer.run({
      eachMessage: async ({ topic, partition, message }) => {
        try {
          const event = JSON.parse(message.value.toString());
          // Broadcast to all connected clients
          // In a multi-server setup, Kafka ensures that each server's broadcaster group 
          // gets the message and sends it to its own connected sockets, or Redis Pub/Sub could be used alongside.
          io.emit('location-update', event);
        } catch (error) {
          console.error('Broadcaster Consumer Error parsing message:', error);
        }
      },
    });

    console.log('Socket Broadcaster Consumer started');

    await dbConsumer.connect();
    await dbConsumer.subscribe({ topic: 'location-updates', fromBeginning: false });

    await dbConsumer.run({
      eachMessage: async ({ topic, partition, message }) => {
        try {
          const event = JSON.parse(message.value.toString());
          
          // Simulate a heavy DB write operation
          // This demonstrates why we don't want to do this in the socket.on('send-location') directly.
          // By putting it in Kafka, we can throttle, batch, and decouple it.
          setTimeout(() => {
            console.log(`[DB PROCESSOR] Saving location for User ID: ${event.userId} (Lat: ${event.lat}, Lng: ${event.lng}) to database...`);
          }, 1000); 

        } catch (error) {
          console.error('DB Consumer Error parsing message:', error);
        }
      },
    });

    console.log('DB Processor Consumer started');

  } catch (error) {
    console.error('Error starting consumers', error);
  }
}

startConsumers();
