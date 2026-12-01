import { Access } from '../../auth/access.mjs';
import { deleteDevice, listDevices } from '../../devices/device-repository.mjs';
import { defineRoute } from '../../http/define-route.mjs';
import { getPathParam } from '../../http/request.mjs';
import { badRequest, jsonResponse } from '../../http/responses.mjs';

const DEVICE_ID_PATTERN = /^[a-f0-9]{16}$/;

/**
 * GET /api/devices
 *
 * Lists the owner's paired devices so the person can see what has access to their vault. The answer
 * marks the device that asked with `current: true`.
 */
export const listDevicesHandler = defineRoute({
  name: 'listDevices',
  method: 'GET',
  access: Access.DEVICE,
  failureMessage: 'Failed to list devices',
  async handle({ event, caller }) {
    const devices = await listDevices(caller.ownerId);
    const withCurrent = devices.map((device) => ({
      ...device,
      current: device.deviceId === caller.deviceId
    }));

    return jsonResponse(200, { devices: withCurrent }, event);
  }
});

/**
 * DELETE /api/devices/{deviceId}
 *
 * Signs a device out for good: its token stops working on the next request. A device may
 * remove itself (that is how "Unpair this PC" works).
 */
export const revokeDeviceHandler = defineRoute({
  name: 'revokeDevice',
  method: 'DELETE',
  access: Access.DEVICE,
  failureMessage: 'Failed to remove the device',
  async handle({ event, caller }) {
    const deviceId = getPathParam(event, 'deviceId');
    if (!DEVICE_ID_PATTERN.test(deviceId || '')) {
      return badRequest('Invalid device id', event);
    }

    const removed = await deleteDevice(caller.ownerId, deviceId);
    console.info('revokeDevice', { deviceId, removed, by: caller.deviceId });

    return jsonResponse(200, { deviceId, removed }, event);
  }
});
