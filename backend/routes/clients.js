// This file stores all the API endpoints for making calls to the "clients" collection in the MongoDB database

// Import functionalities
const express = require('express');
const router = express.Router();
const { HttpError } = require('../middleware/errorHandler');
const mongoose = require('mongoose');
// Middleware for authorization. For API calls that require authorization, this middleware checks if the header of API calls have a valid security token. If no security token or invalid security token, then the API call is not made.
const {requireAuth,requireRole} = require('../auth/authMiddleWare');
const {withOrg} = require('../auth/orgMiddleWare');

// importing data model schemas
const { clients, events } = require('../models/models');

// API Endpoint to Get all clients
router.get('/', requireAuth, async (req, res, next) => {
  try {
    const cli = await clients.find(withOrg({}, req));
    res.json(cli);
  } catch (err) {
    next(err);
  }
});

// API endpoint to GET single client by ID
router.get('/id/:id', requireAuth, (req, res, next) => {
  clients.findOne(withOrg({ _id : req.params.id }, req), (error, data) => {
    if (error) {
      return next(error);
    } else if (!data) {
      return next(new HttpError(404, 'Client not found'));
    } else {
      res.json(data);
    }
  });
});

// API endpoint to GET entries based on search query
// Ex: '...?firstName=Bob&lastName=&searchBy=name'
router.get('/search', requireAuth, (req, res, next) => {
  const dbQuery = withOrg({}, req);
  let queryArray = [];
  const literalRegex = (value) => {
    if (typeof value !== 'string') throw new HttpError(400, 'Invalid search value');
    return new RegExp(value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
  };

  switch (req.query.searchBy) {
    case "name":
      if (req.query.firstName) {
        const firstNameRegex = literalRegex(req.query.firstName);
        queryArray.push({ firstName: { $regex: firstNameRegex } });
      }
      if (req.query.lastName) {
        const lastNameRegex = literalRegex(req.query.lastName);
        queryArray.push({ lastName: { $regex: lastNameRegex } });
      }
      break;
    case "number":
      if (req.query.phoneNumber) {
        const phoneNumberRegex = literalRegex(req.query.phoneNumber);
        queryArray.push({
          "phoneNumber.primary": { $regex: phoneNumberRegex },
        });
      }
      break;
    default:
      return next(new HttpError(400, "invalid searchBy"));
  }

  if (queryArray.length) dbQuery["$and"] = queryArray;
  clients.find(dbQuery, (error, data) => {
    if (error) {
      return next(error);
    } else {
      res.json(data);
    }
  });
});

// POST create new client
router.post('/', requireAuth, requireRole('editor'), (req, res, next) => {
  const newClient = req.body;
  newClient.orgs = [req.user.orgId]; // Add the orgId to the new client object
  clients.create(newClient, (error, data) => {
    if (error) {
      return next(error);
    } else {
      res.status(200).send("New client created successfully");
    }
  });
});

// API endpoint to PUT update client
router.put("/update/:id", requireAuth, requireRole('editor'), (req, res, next) => {

  const updateData = { ...req.body };

  // Prevent changing the organization
  delete updateData.orgs;

  clients.findOneAndUpdate(
    withOrg({ _id: req.params.id }, req),
    updateData,
    { runValidators: true },
    (error, data) => {
      if (error) {
        return next(error);
      } else if (!data) {
        return next(new HttpError(404, "Client not found."));
      } else {
        res.status(200).send("Client updated successfully");
      }
    }
  );
});

// API endpoint to hard delete client by ID, can be only be done if client is not signed up for events
router.delete("/:id", requireAuth, requireRole('editor'), (req, res, next) => {
  clients.findOne(withOrg({ _id : req.params.id }, req), (error, data) => {
    if (error) {
      return next(error);
    } else if (!data) {
      return next(new HttpError(404, "Client not found"));
    } else {
      events.find(withOrg({ attendees: req.params.id }, req, "org"),(error, data) => {
        if (error) {
          return next(error);
        } else {
          // only delete event if no client is not signed up for any event
          if (data.length === 0)
            clients.findOneAndDelete(withOrg({ _id: req.params.id }, req), (error, data) => {
              if (error) {
                return next(error);
              } else if (!data) {
                return next(new HttpError(404, 'Client not found'));
              } else {
                res.status(200).send("Client deleted successfully");
              }
            });
          else 
            return next(new HttpError(406, "Client is signed up for events and can't be deleted."));
        }
      });
    }
  });
});

// GET clients by zip code for dashboard
router.get('/byzip', requireAuth, async (req, res, next) => {
  try {
    const data = await clients.aggregate([
      {
        $match: {
          "address.zip": { $exists: true, $ne: "" },
          orgs: new mongoose.Types.ObjectId(req.user.orgId)
        }
      },
      {
        $group: {
          _id: "$address.zip",
          count: { $sum: 1 }
        }
      }
    ]);

    res.json(data);
  } catch (error) {
    next(error);
  }
});

module.exports = router;
