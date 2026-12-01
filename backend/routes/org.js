// This file contains API endpoints for interacting with the "org" collection in MongoDB
const express = require('express');
const router = express.Router();
const { HttpError } = require('../middleware/errorHandler');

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
      return next(new HttpError(404, 'Organization not found'));
    }

    res.json(data.name);

  } catch (error) {
    next(error);
  }

});

module.exports = router;

