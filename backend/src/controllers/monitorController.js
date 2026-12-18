import Monitor from '../models/Monitor.js';
import Check from '../models/Check.js';
import Incident from '../models/Incident.js';
import AppError from '../utils/AppError.js';

export const list = async (req, res) => {
  const monitors = await Monitor.find({ user: req.user.id }).sort({ createdAt: -1 });
  res.status(200).json({ monitors });
};

export const create = async (req, res) => {
  const { name, url, interval } = req.body;
  const monitor = await Monitor.create({
    name,
    url,
    interval,
    user: req.user.id,
  });
  res.status(201).json({ monitor });
};

export const getOne = async (req, res) => {
  const monitor = await Monitor.findOne({ _id: req.params.id, user: req.user.id });
  if (!monitor) {
    throw new AppError('Monitor not found', 404);
  }
  res.status(200).json({ monitor });
};

export const update = async (req, res) => {
  const { name, url, interval } = req.body;
  const changes = {};
  if (name !== undefined) changes.name = name;
  if (url !== undefined) changes.url = url;
  if (interval !== undefined) changes.interval = interval;

  if (url !== undefined) {
    changes.lastStatus = 'pending';
    changes.lastCheckedAt = null;
  }

  const monitor = await Monitor.findOneAndUpdate(
    { _id: req.params.id, user: req.user.id },
    changes,
    { new: true, runValidators: true }
  );
  if (!monitor) {
    throw new AppError('Monitor not found', 404);
  }
  res.status(200).json({ monitor });
};

export const setActive = async (req, res) => {
  const { isActive } = req.body;
  const monitor = await Monitor.findOneAndUpdate(
    { _id: req.params.id, user: req.user.id },
    { isActive },
    { new: true, runValidators: true }
  );
  if (!monitor) {
    throw new AppError('Monitor not found', 404);
  }
  res.status(200).json({ monitor });
};

export const remove = async (req, res) => {
  const monitor = await Monitor.findOne({ _id: req.params.id, user: req.user.id });
  if (!monitor) {
    throw new AppError('Monitor not found', 404);
  }
  await Monitor.deleteOne({ _id: req.params.id, user: req.user.id });
  await Check.deleteMany({ monitor: req.params.id });
  await Incident.deleteMany({ monitor: req.params.id });
  res.status(204).end();
};
