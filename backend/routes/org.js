// This file contains API endpoints for interacting with the "org" collection in MongoDB
const express = require('express');
const router = express.Router();

// Middleware for authorization
const { requireAuth } = require('../auth/authMiddleWare');

// Importing data model schemas
const { orgs } = require('../models/models');


// API endpoint to get the logged-in user's organization
router.get('/', requireAuth, async (req, res, next) => {
  try {
    const data = await orgs.findOne({
      _id: req.user.orgId
    });

    if (!data) {
      return res.status(404).send('Organization not found');
    }

    res.json(data.name);

  } catch (error) {
    next(error);
  }

  console.log('Organization ID from JWT:', req.user.orgId);
  console.log('Organization ID from ENV:', process.env.ORG_ID);
});

module.exports = router;

