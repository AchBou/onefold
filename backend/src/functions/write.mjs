import { deleteAssetHandler, listDeletedAssetsHandler, restoreAssetHandler } from '../handlers/assets/delete-asset.mjs';
import { getAssetIntegrityHandler } from '../handlers/assets/get-asset-integrity.mjs';
import { listDevicesHandler, revokeDeviceHandler } from '../handlers/devices/manage-devices.mjs';
import { putItemHandler } from '../handlers/put-item.mjs';
import { updateTagsHandler } from '../handlers/tags/update-tags.mjs';
import { signUploadHandler } from '../handlers/uploads/sign-upload.mjs';
import { createRouter } from '../http/router.mjs';

// WriteFunction: changing the vault.
//
// - uploads and repair       paired devices and phones (Access.UPLOADER)
// - tags, delete, restore    paired devices only (Access.DEVICE)
// - managing devices         paired devices only
//
// Every key here must also be an HttpApi event of WriteFunction in template.yaml
// (a unit test checks they match).
export const routes = {
  // Uploads
  'POST /api/uploads/sign': signUploadHandler,
  'OPTIONS /api/uploads/sign': signUploadHandler,
  'POST /api': putItemHandler,
  'OPTIONS /api': putItemHandler,
  'GET /api/assets/{id}/integrity': getAssetIntegrityHandler,
  'OPTIONS /api/assets/{id}/integrity': getAssetIntegrityHandler,

  // Tags
  'PATCH /api/assets/{id}/tags': updateTagsHandler,
  'OPTIONS /api/assets/{id}/tags': updateTagsHandler,

  // Delete and restore
  'DELETE /api/assets/{id}': deleteAssetHandler,
  'OPTIONS /api/assets/{id}': deleteAssetHandler,
  'POST /api/assets/{id}/restore': restoreAssetHandler,
  'OPTIONS /api/assets/{id}/restore': restoreAssetHandler,
  'GET /api/desktop/deleted': listDeletedAssetsHandler,
  'OPTIONS /api/desktop/deleted': listDeletedAssetsHandler,

  // Devices
  'GET /api/devices': listDevicesHandler,
  'OPTIONS /api/devices': listDevicesHandler,
  'DELETE /api/devices/{deviceId}': revokeDeviceHandler,
  'OPTIONS /api/devices/{deviceId}': revokeDeviceHandler
};

export const handler = createRouter(routes);
