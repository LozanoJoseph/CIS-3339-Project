// This file contains API endpoints for interacting with the "services" collection of the MongoDB database
const express = require('express');
const router = express.Router();
const { HttpError } = require('../middleware/errorHandler');

// Import services and events schemas
const { services, events } = require('../models/models');

// Middleware for authorization
const { requireAuth, requireRole } = require('../auth/authMiddleWare');
const { withOrg } = require('../auth/orgMiddleWare');


// API endpoint to GET all services for the logged-in user's organization
router.get('/', requireAuth, async (req, res, next) => {
  try {
    const data = await services
      .find(withOrg({}, req, 'org'))
      .sort({ updatedAt: -1 });

    res.json(data);
  } catch (error) {
    next(error);
  }
});


// API endpoint to GET single service by ID
router.get('/id/:id', requireAuth, async (req, res, next) => {
  try {
    const data = await services.findOne(
      withOrg({ _id: req.params.id }, req, 'org')
    );

    if (!data) {
      return next(new HttpError(404, 'Service not found'));
    }

    res.json(data);
  } catch (error) {
    next(error);
  }
});


// API endpoint to GET entries based on search query
router.get('/search', requireAuth, async (req, res, next) => {
  try {
    const dbQuery = {};

    switch (req.query.searchBy) {
      case 'name':
        dbQuery.name = {
          $regex: req.query.name || '',
          $options: 'i'
        };
        break;

      case 'description':
        dbQuery.description = {
          $regex: req.query.description || '',
          $options: 'i'
        };
        break;

      default:
        return next(new HttpError(400, 'Invalid searchBy'));
    }

    const data = await services.find(
      withOrg(dbQuery, req, 'org')
    );

    res.json(data);
  } catch (error) {
    next(error);
  }
});


// API endpoint to POST new service
router.post(
  '/',
  requireAuth,
  requireRole('editor'),
  async (req, res, next) => {
    try {
      const newService = {
        ...req.body,
        org: req.user.orgId
      };

      await services.create(newService);

      res.status(201).send('New service created successfully');
    } catch (error) {
      next(error);
    }
  }
);


// API endpoint to PUT update service
router.put(
  '/update/:id',
  requireAuth,
  requireRole('editor'),
  async (req, res, next) => {
    try {
      const updateData = { ...req.body };

      // Prevent changing the service's organization
      delete updateData.org;

      const data = await services.findOneAndUpdate(
        withOrg({ _id: req.params.id }, req, 'org'),
        updateData,
        { new: true, runValidators: true }
      );

      if (!data) {
        return next(new HttpError(404, 'Service not found'));
      }

      res.status(200).send('Service updated successfully');
    } catch (error) {
      next(error);
    }
  }
);


// API endpoint to hard DELETE service by ID
router.delete(
  '/:id',
  requireAuth,
  requireRole('editor'),
  async (req, res, next) => {
    try {
      // First verify that the service belongs to the logged-in user's organization
      const service = await services.findOne(
        withOrg({ _id: req.params.id }, req, 'org')
      );

      if (!service) {
        return next(new HttpError(404, 'Service not found'));
      }

      // Check whether events in this organization are using this service
      const serviceEvents = await events.find(
        withOrg({ services: req.params.id }, req, 'org')
      );

      // Only delete service if no events are using it
      if (serviceEvents.length !== 0) {
        return next(new HttpError(400, 'Service can not be deleted since it is being used by events.'));
      }

      await services.findOneAndDelete(
        withOrg({ _id: req.params.id }, req, 'org')
      );

      res.status(200).send('Service deleted successfully');
    } catch (error) {
      next(error);
    }
  }
);


module.exports = router;

