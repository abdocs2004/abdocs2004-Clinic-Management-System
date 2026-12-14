import Room from '../models/Room.js';
import User from '../models/User.js';
import { ApiError } from '../utils/apiError.js';
import { audit } from '../utils/audit.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const listRooms = asyncHandler(async (req, res) => {
  const filter = req.query.all === 'true' ? {} : { active: true };
  const rooms = await Room.find(filter).sort({ name: 1 });
  res.json({ success: true, data: rooms });
});

export const createRoom = asyncHandler(async (req, res) => {
  const { name, code } = req.body;
  const room = await Room.create({ name, ...(code ? { code } : {}) });
  await audit(req, 'ROOM_CREATED', 'Room', room._id, { name: room.name });
  res.status(201).json({ success: true, data: room });
});

export const updateRoom = asyncHandler(async (req, res) => {
  const room = await Room.findById(req.params.id);
  if (!room) throw new ApiError(404, 'الغرفة غير موجودة');

  if (req.body.active === false && room.active) {
    const linkedDoctor = await User.exists({ role: 'DOCTOR', room: room._id, active: true });
    if (linkedDoctor) {
      throw new ApiError(409, 'لا يمكن تعطيل غرفة مرتبطة بطبيب فعّال؛ قم بفكّ الارتباط أولًا');
    }
  }

  if (req.body.name !== undefined) room.name = req.body.name;
  if (req.body.code !== undefined) room.code = req.body.code;
  if (req.body.active !== undefined) room.active = req.body.active;

  await room.save();
  await audit(req, 'ROOM_UPDATED', 'Room', room._id, { fields: Object.keys(req.body) });
  res.json({ success: true, data: room });
});
