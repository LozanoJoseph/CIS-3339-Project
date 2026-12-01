
// This file contains API endpoints for interacting with the "events" collection in the MongoDB database

const express = require("express");
const router = express.Router();
const { HttpError } = require('../middleware/errorHandler');

// Middleware for authorization
const { requireAuth, requireRole } = require("../auth/authMiddleWare");
const { withOrg } = require("../auth/orgMiddleWare");

// Importing data model schemas
const { events, clients } = require("../models/models");


// API endpoint to GET all events for the logged-in user's organization
router.get("/", requireAuth, async (req, res, next) => {
  try {
    const data = await events
      .find(withOrg({}, req, "org"))
      .sort({ date: -1 });

    res.json(data);
  } catch (error) {
    next(error);
  }
});


// API endpoint to GET single event by ID
router.get("/id/:id", requireAuth, async (req, res, next) => {
  try {
    const data = await events.findOne(
      withOrg({ _id: req.params.id }, req, "org")
    );

    if (!data) {
      return next(new HttpError(404, "Event not found"));
    }

    res.json(data);
  } catch (error) {
    next(error);
  }
});


// API endpoint to GET events based on search query
router.get("/search/", requireAuth, async (req, res, next) => {
  try {
    const dbQuery = {};

    switch (req.query.searchBy) {
      case "name":
        dbQuery.name = {
          $regex: req.query.name || "",
          $options: "i"
        };
        break;

      case "date":
        dbQuery.date = req.query.eventDate;
        break;

      default:
        return next(new HttpError(400, "Invalid searchBy"));
    }

    const data = await events.find(
      withOrg(dbQuery, req, "org")
    );

    res.json(data);
  } catch (error) {
    next(error);
  }
});


// API endpoint to GET events for which a client is signed up
router.get("/client/:id", requireAuth, async (req, res, next) => {
  try {
    // First verify that the client belongs to the logged-in user's organization
    const client = await clients.findOne(
      withOrg({ _id: req.params.id }, req)
    );

    if (!client) {
      return next(new HttpError(404, "Client not found"));
    }

    const data = await events.find(
      withOrg({ attendees: req.params.id }, req, "org")
    );

    res.json(data);
  } catch (error) {
    next(error);
  }
});


// API endpoint to GET events for which a client is not signed up
router.get(
  "/client/:id/not-registered",
  requireAuth,
  async (req, res, next) => {
    try {
      const client = await clients.findOne(
        withOrg({ _id: req.params.id }, req)
      );

      if (!client) {
        return next(new HttpError(404, "Client not found"));
      }

      const data = await events.find(
        withOrg(
          { attendees: { $nin: [req.params.id] } },
          req,
          "org"
        )
      );

      res.json(data);
    } catch (error) {
      next(error);
    }
  }
);


// API endpoint to GET attendee details for an event
router.get("/attendees/:id", requireAuth, async (req, res, next) => {
  try {
    const event = await events.findOne(
      withOrg({ _id: req.params.id }, req, "org")
    );

    if (!event) {
      return next(new HttpError(404, "Event not found"));
    }

    const attendeeIds = event.attendees;

    const attendeeClients = await clients.find(
      withOrg({ _id: { $in: attendeeIds } }, req)
    );

    res.json(attendeeClients);
  } catch (error) {
    next(error);
  }
});


// API endpoint to GET all events for a given service
router.get("/service/:id", requireAuth, async (req, res, next) => {
  try {
    const eventsWithService = await events
      .find(
        withOrg({ services: { $in: [req.params.id] } }, req, "org")
      )
      .select({ _id: 1, name: 1, date: 1, address: { line1: 1 } })
      .lean();

    res.json(eventsWithService);
  } catch (error) {
    next(error);
  }
});


// API endpoint to POST new event
router.post(
  "/",
  requireAuth,
  requireRole("editor"),
  async (req, res, next) => {
    try {
      const newEvent = {
        ...req.body,
        org: req.user.orgId
      };

      // Do not allow the request body to choose the organization
      const data = await events.create(newEvent);

      res.status(201).send("New event created successfully");
    } catch (error) {
      next(error);
    }
  }
);


// API endpoint to PUT update event
router.put(
  "/update/:id",
  requireAuth,
  requireRole("editor"),
  async (req, res, next) => {
    try {
      const updateData = { ...req.body };

      // Prevent changing the event's organization
      delete updateData.org;

      const data = await events.findOneAndUpdate(
        withOrg({ _id: req.params.id }, req, "org"),
        updateData,
        { new: true, runValidators: true }
      );

      if (!data) {
        return next(new HttpError(404, "Event not found"));
      }

      res.status(200).send("Event updated successfully");
    } catch (error) {
      next(error);
    }
  }
);


// API endpoint to PUT add attendee to event
router.put(
  "/register",
  requireAuth,
  requireRole("editor"),
  async (req, res, next) => {
    try {
      const eventId = req.query.event;
      const clientId = req.query.client;

      // Verify the client belongs to this organization
      const client = await clients.findOne(
        withOrg({ _id: clientId }, req)
      );

      if (!client) {
        return next(new HttpError(404, "Client not found"));
      }

      // Add the client only if they are not already registered
      const event = await events.findOneAndUpdate(
        withOrg({
          _id: eventId,
          attendees: { $ne: clientId }
        }, req, "org"),
        { $addToSet: { attendees: clientId } },
        { new: true }
      );

      if (!event) {
        const existingEvent = await events.findOne(
          withOrg({ _id: eventId }, req, "org")
        );

        if (!existingEvent) {
          return next(new HttpError(404, "Event not found"));
        }

        return res.status(200).json({ message: "Already registered" });
      }

      return res.status(200).json(event);
    } catch (error) {
      next(error);
    }
  }
);


// API endpoint to PUT remove attendee from event
router.put(
  "/deregister",
  requireAuth,
  requireRole("editor"),
  async (req, res, next) => {
    try {
      const eventId = req.query.event;
      const clientId = req.query.client;

      // Verify the event belongs to this organization
      const event = await events.findOne(
        withOrg({ _id: eventId }, req, "org")
      );

      if (!event) {
        return next(new HttpError(404, "Event not found"));
      }

      // Verify the client belongs to this organization
      const client = await clients.findOne(
        withOrg({ _id: clientId }, req)
      );

      if (!client) {
        return next(new HttpError(404, "Client not found"));
      }

      const updatedEvent = await events.findOneAndUpdate(
        withOrg({ _id: eventId, attendees: clientId }, req, "org"),
        { $pull: { attendees: clientId } },
        { new: true }
      );

      if (!updatedEvent) {
        const existingEvent = await events.findOne(
          withOrg({ _id: eventId }, req, "org")
        );

        if (!existingEvent) {
          return next(new HttpError(404, "Event not found"));
        }

        return res.status(200).json({ message: "Not registered" });
      }

      await clients.updateOne(
        withOrg({ _id: clientId }, req),
        { $pull: { events: eventId } }
      );

      return res.status(200).json(updatedEvent);
    } catch (error) {
      next(error);
    }
  }
);


// API endpoint to hard DELETE event by ID
router.delete(
  "/:id",
  requireAuth,
  requireRole("editor"),
  async (req, res, next) => {
    try {
      const event = await events.findOne(
        withOrg({ _id: req.params.id }, req, "org")
      );

      if (!event) {
        return next(new HttpError(404, "Event not found"));
      }

      // Only delete event if no clients are signed up
      if (event.attendees.length !== 0) {
        return next(new HttpError(400, "Event has attendees and can't be deleted."));
      }

      await events.findOneAndDelete(
        withOrg({ _id: req.params.id }, req, "org")
      );

      res.status(200).send("Event deleted successfully");
    } catch (error) {
      next(error);
    }
  }
);


// GET event attendance for the past two months for dashboard
router.get("/attendance", requireAuth, async (req, res, next) => {
  try {
    const twoMonthsAgo = new Date();
    twoMonthsAgo.setMonth(twoMonthsAgo.getMonth() - 2);

    const data = await events
      .find(
        withOrg({ date: { $gte: twoMonthsAgo } }, req, "org")
      )
      .sort({ date: 1 });

    res.json(data);
  } catch (error) {
    next(error);
  }
});


module.exports = router;
