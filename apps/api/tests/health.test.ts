import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { app } from '../src/index';

describe('Health API', () => {
  it('GET /api/health should report health, uptime, environment, and services', async () => {
    const res = await request(app).get('/api/health');
    // In test environment without DB, it reports 503 degraded safely
    expect([200, 503]).toContain(res.status);
    expect(res.body).toHaveProperty('status');
    expect(res.body).toHaveProperty('uptimeSeconds');
    expect(res.body).toHaveProperty('timestamp');
    expect(res.body).toHaveProperty('environment');
    expect(res.body).toHaveProperty('database');
    expect(res.body.database).toHaveProperty('isConnected');
    expect(res.body.database).toHaveProperty('state');
    expect(res.body).toHaveProperty('services');
    expect(res.body.services).toHaveProperty('database');
    expect(res.body.services).toHaveProperty('authJwt');
    expect(res.body.services).toHaveProperty('emailOtpBrevo');
  });
});
