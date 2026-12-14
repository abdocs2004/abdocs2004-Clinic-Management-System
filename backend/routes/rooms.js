import { Router } from 'express';
import { authenticate } from '../middleware/auth.js';
import { can } from '../middleware/can.js';
import { validate } from '../middleware/validate.js';
import { validateObjectId } from '../middleware/validateObjectId.js';
import { createRoomSchema, updateRoomSchema } from '../validators/roomValidators.js';
import { listRooms, createRoom, updateRoom } from '../controllers/roomController.js';
import { deleteEntity } from '../controllers/entityDeleteController.js';

const router = Router();
router.use(authenticate);

router.get('/', can('rooms:read'), listRooms);
router.post('/', can('rooms:write'), validate({ body: createRoomSchema }), createRoom);
router.patch('/:id', validateObjectId('id'), can('rooms:write'), validate({ body: updateRoomSchema }), updateRoom);

router.delete('/:id', validateObjectId('id'), can('rooms:write'), deleteEntity('room'));

export default router;
