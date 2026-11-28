
const mongoose = require('mongoose');
const bcrypt = require('bcrypt');
const crypto = require('crypto');
const path = require('path');

// Load the backend .env file
require('dotenv').config({
  path: path.resolve(__dirname, '../.env')
});

// Import existing database models
const {
  orgs,
  users,
  clients,
  services,
  events
} = require('../models/models');

// Validate configuration before connecting
const requiredVariables = [
  'MONGO_URL',
  'ORG_ID',
  'JWT_SECRET',
  'CORS_ORIGIN',
  'SEED_VIEWER_USERNAME',
  'SEED_VIEWER_PASSWORD',
  'SEED_EDITOR_USERNAME',
  'SEED_EDITOR_PASSWORD'
];

async function initializeDatabase() {
  try {
    // Check required environment variables
    const missing = requiredVariables.filter(
      (variable) => !process.env[variable]
    );

    if (missing.length > 0) {
      throw new Error(
        `Missing environment variables: ${missing.join(', ')}`
      );
    }

    // Validate organization ID
    if (!mongoose.Types.ObjectId.isValid(process.env.ORG_ID)) {
      throw new Error('ORG_ID must be a valid MongoDB ObjectId');
    }

    const orgId = new mongoose.Types.ObjectId(process.env.ORG_ID);

    console.log('Configuration validated.');
    console.log('Connecting to MongoDB...');

    await mongoose.connect(process.env.MONGO_URL);

    console.log('MongoDB connected.');

    // Create predictable IDs unique to this organization
    function makeId(label) {
      const hash = crypto
        .createHash('sha256')
        .update(`${orgId.toString()}:${label}`)
        .digest('hex')
        .slice(0, 24);

      return new mongoose.Types.ObjectId(hash);
    }

    // Create or update the organization
    await orgs.updateOne(
      { _id: orgId },
      {
        $set: {
          name: 'CIS3339 Group 17 Project'
        }
      },
      { upsert: true }
    );

    console.log('Organization initialized.');

    // Create the unique username/organization index
    await users.createIndexes();

    // Create or update a demo account
    async function seedUser(username, password, role, label) {
      const existingUser = await users.findOne({
        username,
        org: orgId
      });

      let hashedPassword;

      // Avoid generating a new hash if the password is already correct
      if (
        existingUser &&
        await bcrypt.compare(password, existingUser.password)
      ) {
        hashedPassword = existingUser.password;
      } else {
        hashedPassword = await bcrypt.hash(password, 10);
      }

      await users.updateOne(
        {
          username,
          org: orgId
        },
        {
          $set: {
            password: hashedPassword,
            role
          },
          $setOnInsert: {
            _id: makeId(label),
            username,
            org: orgId
          }
        },
        { upsert: true }
      );

      console.log(`${role} account initialized: ${username}`);
    }

    // Create viewer and editor accounts
    await seedUser(
      process.env.SEED_VIEWER_USERNAME,
      process.env.SEED_VIEWER_PASSWORD,
      'viewer',
      'viewer'
    );

    await seedUser(
      process.env.SEED_EDITOR_USERNAME,
      process.env.SEED_EDITOR_PASSWORD,
      'editor',
      'editor'
    );

    // Create a sample client
    const clientId = makeId('sample-client');

    await clients.updateOne(
      { _id: clientId },
      {
        $setOnInsert: {
          _id: clientId,
          firstName: 'John',
          lastName: 'Smith',
          email: 'john.smith@example.com',
          phoneNumber: {
            primary: '7135550100'
          },
          address: {
            city: 'Houston',
            zip: '77002'
          },
          orgs: [orgId]
        }
      },
      { upsert: true }
    );

    console.log('Sample client initialized.');

    // Create a sample service
    const serviceId = makeId('sample-service');

    await services.updateOne(
      { _id: serviceId },
      {
        $setOnInsert: {
          _id: serviceId,
          name: 'Community Assistance',
          description: 'General community support services.',
          status: 'Active',
          org: orgId
        }
      },
      { upsert: true }
    );

    console.log('Sample service initialized.');

    // Create a sample event
    const eventId = makeId('sample-event');

    await events.updateOne(
      { _id: eventId },
      {
        $setOnInsert: {
          _id: eventId,
          org: orgId,
          name: 'Community Support Event',
          services: [serviceId],
          date: new Date('2027-06-15T10:00:00'),
          address: {
            city: 'Houston',
            zip: '77002'
          },
          description: 'A sample event for application testing.',
          attendees: []
        }
      },
      { upsert: true }
    );

    // Register the sample client for the sample event
    await events.updateOne(
      {
        _id: eventId,
        org: orgId
      },
      {
        $addToSet: {
          attendees: clientId
        }
      }
    );

    console.log('Sample event initialized.');
    console.log('Sample client registered for the event.');

    console.log('\nDatabase initialization completed successfully.');
    console.log('---------------------------------------');
    console.log('Organization:', orgId.toString());
    console.log('Viewer:', process.env.SEED_VIEWER_USERNAME);
    console.log('Editor:', process.env.SEED_EDITOR_USERNAME);
    console.log('Sample clients: 1');
    console.log('Sample services: 1');
    console.log('Sample events: 1');
    console.log('Event registrations: 1');
    console.log('---------------------------------------');

  } catch (error) {
    console.error('\nDatabase initialization failed:');
    console.error(error.message);

    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
    console.log('Database connection closed.');
  }
}

initializeDatabase();
