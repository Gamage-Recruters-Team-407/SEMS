import { timingSafeEqual } from 'node:crypto';
import express from 'express';
import { runScheduledAttendanceCheckout } from '../services/attendanceLifecycleService.js';

const router = express.Router();

router.get('/auto-checkout', async (req, res) => {
  const expected = process.env.CRON_SECRET;
  const authorization = req.get('authorization') || '';
  const supplied = authorization.startsWith('Bearer ')
    ? authorization.slice('Bearer '.length)
    : '';

  if (!expected) {
    return res.status(503).json({
      success: false,
      message: 'Scheduled attendance checkout is not configured.',
    });
  }

  const expectedBuffer = Buffer.from(expected);
  const suppliedBuffer = Buffer.from(supplied);
  if (
    expectedBuffer.length !== suppliedBuffer.length ||
    !timingSafeEqual(expectedBuffer, suppliedBuffer)
  ) {
    return res.status(401).json({
      success: false,
      message: 'Unauthorized scheduled attendance request.',
    });
  }

  try {
    const result = await runScheduledAttendanceCheckout();
    return res.status(200).json({ success: true, data: result });
  } catch (error) {
    console.error('Cron attendance checkout failed:', error);
    return res.status(500).json({
      success: false,
      message: 'Scheduled attendance checkout failed.',
    });
  }
});

export default router;
