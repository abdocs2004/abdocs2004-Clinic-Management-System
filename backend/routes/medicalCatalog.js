import { Router } from 'express';
import { authenticate } from '../middleware/auth.js';
import { can } from '../middleware/can.js';
import { validate } from '../middleware/validate.js';
import { validateObjectId } from '../middleware/validateObjectId.js';
import {
  createCategorySchema, updateCategorySchema, createMedicalServiceSchema,
  updateMedicalServiceSchema, importMedicalServicesSchema,
} from '../validators/medicalCatalogValidators.js';
import {
  getCategories, postCategory, patchCategory, getServices, postService, patchService, postImport,
} from '../controllers/medicalCatalogController.js';
import { deleteEntity } from '../controllers/entityDeleteController.js';

const router = Router();
router.use(authenticate);

router.get('/categories', can('medicalCatalog:read'), getCategories);
router.post('/categories', can('medicalCatalog:write'), validate({ body: createCategorySchema }), postCategory);
router.patch('/categories/:id', validateObjectId('id'), can('medicalCatalog:write'), validate({ body: updateCategorySchema }), patchCategory);

router.get('/services', can('medicalCatalog:read'), getServices);
router.post('/services', can('medicalCatalog:write'), validate({ body: createMedicalServiceSchema }), postService);
router.post('/services/import', can('medicalCatalog:write'), validate({ body: importMedicalServicesSchema }), postImport);
router.patch('/services/:id', validateObjectId('id'), can('medicalCatalog:write'), validate({ body: updateMedicalServiceSchema }), patchService);

router.delete('/categories/:id', validateObjectId('id'), can('medicalCatalog:write'), deleteEntity('medicalCategory'));
router.delete('/services/:id', validateObjectId('id'), can('medicalCatalog:write'), deleteEntity('service'));

export default router;
