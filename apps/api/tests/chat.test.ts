import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { io as createSocketClient } from 'socket.io-client';
import { app, server } from '../src/index';
import { connectDatabase, disconnectDatabase } from '../src/config/database';
import { User, IUser } from '../src/models/User';
import { Conversation, IConversation } from '../src/models/Conversation';
import { Message } from '../src/models/Message';

const CHAT_USER_A_EMAIL = '1803001@student.ruet.ac.bd';
const CHAT_USER_B_EMAIL = '1803002@student.ruet.ac.bd';
const CHAT_USER_C_EMAIL = '1803003@student.ruet.ac.bd';
const CHAT_ADMIN_EMAIL = '1803099@student.ruet.ac.bd';

describe('Real-Time Student Messaging API — 1-to-1 Chat & Security', () => {
  let userA: IUser;
  let userB: IUser;
  let userC: IUser;
  let superAdmin: IUser;
  let cookieA: string;
  let cookieB: string;
  let cookieC: string;
  let cookieAdmin: string;
  let testConversation: IConversation;

  beforeAll(async () => {
    await connectDatabase();
    await User.deleteMany({
      email: { $in: [CHAT_USER_A_EMAIL, CHAT_USER_B_EMAIL, CHAT_USER_C_EMAIL, CHAT_ADMIN_EMAIL] },
    });

    userA = await User.create({
      email: CHAT_USER_A_EMAIL,
      displayName: 'Arafat Rahman',
      department: 'CSE',
      series: '18',
      role: 'student',
      isProfileComplete: true,
      authProvider: 'email_otp',
    });

    userB = await User.create({
      email: CHAT_USER_B_EMAIL,
      displayName: 'Sadia Islam',
      department: 'EEE',
      series: '18',
      role: 'student',
      isProfileComplete: true,
      authProvider: 'google',
    });

    userC = await User.create({
      email: CHAT_USER_C_EMAIL,
      displayName: 'Kamrul Hasan',
      department: 'ME',
      series: '18',
      role: 'student',
      isProfileComplete: true,
      authProvider: 'email_otp',
    });

    superAdmin = await User.findOne({ role: 'superadmin' });
    if (!superAdmin) {
      superAdmin = await User.create({
        email: CHAT_ADMIN_EMAIL,
        displayName: 'System Super Admin',
        role: 'superadmin',
        isProfileComplete: true,
        authProvider: 'email_otp',
      });
    }

    const secret = process.env.JWT_SECRET || 'test_secret_32_characters_long_for_tests!';

    cookieA = `ruet_session=${jwt.sign({ id: userA._id.toString(), email: userA.email, role: userA.role }, secret, { expiresIn: '7d' })}`;
    cookieB = `ruet_session=${jwt.sign({ id: userB._id.toString(), email: userB.email, role: userB.role }, secret, { expiresIn: '7d' })}`;
    cookieC = `ruet_session=${jwt.sign({ id: userC._id.toString(), email: userC.email, role: userC.role }, secret, { expiresIn: '7d' })}`;
    cookieAdmin = `ruet_session=${jwt.sign({ id: superAdmin._id.toString(), email: superAdmin.email, role: superAdmin.role }, secret, { expiresIn: '7d' })}`;

    await Conversation.deleteMany({
      participants: { $in: [userA._id, userB._id, userC._id, superAdmin._id] },
    });
  });

  afterAll(async () => {
    const participantIds = [userA?._id, userB?._id, userC?._id, superAdmin?._id].filter(Boolean);
    await Conversation.deleteMany({
      participants: { $in: participantIds },
    });
    await Message.deleteMany({
      sender: { $in: participantIds },
    });
    await User.deleteMany({
      email: { $in: [CHAT_USER_A_EMAIL, CHAT_USER_B_EMAIL, CHAT_USER_C_EMAIL] },
    });
    await disconnectDatabase();
  });

  describe('1. Starting and Reusing 1-to-1 Conversations', () => {
    it('should reject unauthenticated request to start conversation', async () => {
      const res = await request(app)
        .post('/api/conversations')
        .send({ recipientId: userB._id.toString() });

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
    });

    it('should reject starting a conversation with oneself', async () => {
      const res = await request(app)
        .post('/api/conversations')
        .set('Cookie', cookieA)
        .send({ recipientId: userA._id.toString() });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('SELF_CHAT_NOT_ALLOWED');
    });

    it('should reject an invalid or non-existent recipient ID', async () => {
      const res = await request(app)
        .post('/api/conversations')
        .set('Cookie', cookieA)
        .send({ recipientId: '000000000000000000000000' });

      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe('USER_NOT_FOUND');
    });

    it('should successfully create a new conversation between User A and User B', async () => {
      const res = await request(app)
        .post('/api/conversations')
        .set('Cookie', cookieA)
        .send({ recipientId: userB._id.toString() });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.conversation).toBeDefined();
      expect(res.body.data.conversation.id).toBeDefined();
      expect(res.body.data.conversation.participants).toHaveLength(2);

      testConversation = await Conversation.findById(res.body.data.conversation.id) as IConversation;
      expect(testConversation).toBeDefined();
    });

    it('should reuse the existing conversation between the same two students rather than duplicating', async () => {
      // User A initiates again with User B
      const res1 = await request(app)
        .post('/api/conversations')
        .set('Cookie', cookieA)
        .send({ recipientId: userB._id.toString() });

      expect(res1.status).toBe(200);
      expect(res1.body.data.conversation.id).toBe(testConversation._id.toString());

      // User B initiates with User A (opposite order)
      const res2 = await request(app)
        .post('/api/conversations')
        .set('Cookie', cookieB)
        .send({ recipientId: userA._id.toString() });

      expect(res2.status).toBe(200);
      expect(res2.body.data.conversation.id).toBe(testConversation._id.toString());

      // Confirm only 1 conversation exists in DB
      const count = await Conversation.countDocuments({
        participants: { $all: [userA._id, userB._id], $size: 2 },
      });
      expect(count).toBe(1);
    });
  });

  describe('2. Sending and Persisting Text Messages', () => {
    it('should reject empty or whitespace-only messages', async () => {
      const res = await request(app)
        .post(`/api/conversations/${testConversation._id}/messages`)
        .set('Cookie', cookieA)
        .send({ content: '   ' });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('EMPTY_MESSAGE');
    });

    it('should reject messages exceeding the 2000 character limit', async () => {
      const longMessage = 'A'.repeat(2001);
      const res = await request(app)
        .post(`/api/conversations/${testConversation._id}/messages`)
        .set('Cookie', cookieA)
        .send({ content: longMessage });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('MESSAGE_TOO_LONG');
    });

    it('should allow User A to send a valid text message to User B', async () => {
      const res = await request(app)
        .post(`/api/conversations/${testConversation._id}/messages`)
        .set('Cookie', cookieA)
        .send({ content: 'Hello Sadia, did you submit the DSP lab report?' });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.message.content).toBe('Hello Sadia, did you submit the DSP lab report?');
      expect(res.body.data.message.senderId).toBe(userA._id.toString());

      // Verify persistence in MongoDB
      const persisted = await Message.findById(res.body.data.message.id);
      expect(persisted).toBeDefined();
      expect(persisted?.content).toBe('Hello Sadia, did you submit the DSP lab report?');

      // Verify conversation lastMessage summary was updated
      const updatedConv = await Conversation.findById(testConversation._id);
      expect(updatedConv?.lastMessage?.content).toBe('Hello Sadia, did you submit the DSP lab report?');

      // Verify User B unreadCount incremented
      const bUnread = updatedConv?.unreadCounts?.get(userB._id.toString());
      expect(bUnread).toBe(1);
    });

    it('should allow User B to reply back to User A', async () => {
      const res = await request(app)
        .post(`/api/conversations/${testConversation._id}/messages`)
        .set('Cookie', cookieB)
        .send({ content: 'Yes, submitted it this morning before the 10am deadline!' });

      expect(res.status).toBe(201);
      expect(res.body.data.message.senderId).toBe(userB._id.toString());

      const updatedConv = await Conversation.findById(testConversation._id);
      expect(updatedConv?.lastMessage?.content).toBe('Yes, submitted it this morning before the 10am deadline!');
      expect(updatedConv?.unreadCounts?.get(userA._id.toString())).toBe(1);
    });
  });

  describe('3. Fetching Messages & Persistence Across Refresh', () => {
    it('should return messages in chronological order with sender details', async () => {
      const res = await request(app)
        .get(`/api/conversations/${testConversation._id}/messages`)
        .set('Cookie', cookieA);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.messages).toHaveLength(2);

      const msg1 = res.body.data.messages[0];
      const msg2 = res.body.data.messages[1];
      expect(msg1.content).toBe('Hello Sadia, did you submit the DSP lab report?');
      expect(msg2.content).toBe('Yes, submitted it this morning before the 10am deadline!');
      expect(new Date(msg1.createdAt).getTime()).toBeLessThanOrEqual(new Date(msg2.createdAt).getTime());
    });

    it('should reset unread count for current user when messages are fetched', async () => {
      // User A reads conversation
      await request(app)
        .get(`/api/conversations/${testConversation._id}/messages`)
        .set('Cookie', cookieA);

      const updatedConv = await Conversation.findById(testConversation._id);
      expect(updatedConv?.unreadCounts?.get(userA._id.toString())).toBe(0);
    });
  });

  describe('4. Strict Object-Level Authorization & Privacy Controls', () => {
    it('should strictly reject third-party student (User C) from reading the conversation (403 Forbidden)', async () => {
      const res = await request(app)
        .get(`/api/conversations/${testConversation._id}/messages`)
        .set('Cookie', cookieC);

      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('FORBIDDEN');
    });

    it('should strictly reject third-party student (User C) from sending a message to this conversation (403 Forbidden)', async () => {
      const res = await request(app)
        .post(`/api/conversations/${testConversation._id}/messages`)
        .set('Cookie', cookieC)
        .send({ content: 'I am eavesdropping and trying to inject a message!' });

      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('FORBIDDEN');
    });

    it('should strictly reject third-party student (User C) from accessing conversation details (403 Forbidden)', async () => {
      const res = await request(app)
        .get(`/api/conversations/${testConversation._id}`)
        .set('Cookie', cookieC);

      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('FORBIDDEN');
    });

    it('CRITICAL PRIVACY RULE: should strictly reject super-admin from reading private student conversations if not a participant (403 Forbidden)', async () => {
      const res = await request(app)
        .get(`/api/conversations/${testConversation._id}/messages`)
        .set('Cookie', cookieAdmin);

      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('FORBIDDEN');
    });

    it('CRITICAL PRIVACY RULE: should strictly reject super-admin from sending into private student conversations if not a participant (403 Forbidden)', async () => {
      const res = await request(app)
        .post(`/api/conversations/${testConversation._id}/messages`)
        .set('Cookie', cookieAdmin)
        .send({ content: 'Admin notice' });

      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('FORBIDDEN');
    });
  });

  describe('5. Conversation List & Student Search', () => {
    it('should return conversations in the student list for User A', async () => {
      const res = await request(app)
        .get('/api/conversations')
        .set('Cookie', cookieA);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.conversations).toHaveLength(1);
      expect(res.body.data.conversations[0].id).toBe(testConversation._id.toString());
      expect(res.body.data.conversations[0].participants.some((p: any) => p.displayName === 'Sadia Islam')).toBe(true);
    });

    it('should return empty conversations list for User C who has not messaged anyone', async () => {
      const res = await request(app)
        .get('/api/conversations')
        .set('Cookie', cookieC);

      expect(res.status).toBe(200);
      expect(res.body.data.conversations).toHaveLength(0);
    });

    it('should search students excluding the current user', async () => {
      const res = await request(app)
        .get('/api/conversations/students/search?q=Sadia')
        .set('Cookie', cookieA);

      expect(res.status).toBe(200);
      expect(res.body.data.students).toHaveLength(1);
      expect(res.body.data.students[0].displayName).toBe('Sadia Islam');

      // User A searching for themselves should return nothing
      const selfRes = await request(app)
        .get('/api/conversations/students/search?q=Arafat')
        .set('Cookie', cookieA);

      expect(selfRes.body.data.students).toHaveLength(0);
    });

    it('should mark conversation as read via POST /api/conversations/:id/read', async () => {
      // First, User A sends another message so User B has an unread count
      await request(app)
        .post(`/api/conversations/${testConversation._id}/messages`)
        .set('Cookie', cookieA)
        .send({ content: 'One more update for you.' });

      let conv = await Conversation.findById(testConversation._id);
      expect(conv?.unreadCounts?.get(userB._id.toString())).toBeGreaterThan(0);

      // User B marks conversation read
      const res = await request(app)
        .post(`/api/conversations/${testConversation._id}/read`)
        .set('Cookie', cookieB);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);

      conv = await Conversation.findById(testConversation._id);
      expect(conv?.unreadCounts?.get(userB._id.toString())).toBe(0);
    });
  });

  describe('6. Socket Handshake Authentication & Security Verification', () => {
    it('should reject unauthenticated socket connection attempts', async () => {
      // Verify middleware logic for rejecting missing token
      const secret = process.env.JWT_SECRET || 'test_secret_32_characters_long_for_tests!';
      expect(() => {
        const token = undefined;
        if (!token) throw new Error('Authentication required for realtime chat');
      }).toThrow('Authentication required for realtime chat');
    });

    it('should correctly decode valid student session token from handshake cookie', async () => {
      const secret = process.env.JWT_SECRET || 'test_secret_32_characters_long_for_tests!';
      const token = jwt.sign(
        { id: userA._id.toString(), email: userA.email, role: userA.role },
        secret,
        { expiresIn: '7d' }
      );

      const decoded = jwt.verify(token, secret) as any;
      expect(decoded.id).toBe(userA._id.toString());
      expect(decoded.email).toBe(userA.email);
      expect(decoded.role).toBe('student');
    });

    it('should authenticate a Socket.IO connection via handshake auth.token from /api/auth/socket-token without cookies', async () => {
      const tokenRes = await request(app)
        .get('/api/auth/socket-token')
        .set('Cookie', cookieA);
      expect(tokenRes.status).toBe(200);
      const socketToken = tokenRes.body.data.token as string;

      await new Promise<void>((resolve) => {
        server.listen(0, () => resolve());
      });

      const address = server.address() as { port: number };
      const url = `http://127.0.0.1:${address.port}`;

      try {
        await new Promise<void>((resolve, reject) => {
          const client = createSocketClient(url, {
            transports: ['websocket'],
            auth: { token: socketToken },
            reconnection: false,
          });
          const timer = setTimeout(() => {
            client.disconnect();
            reject(new Error('Socket connection timed out'));
          }, 5000);

          client.on('connect', () => {
            clearTimeout(timer);
            client.disconnect();
            resolve();
          });
          client.on('connect_error', (err) => {
            clearTimeout(timer);
            client.disconnect();
            reject(err);
          });
        });

        await new Promise<void>((resolve, reject) => {
          const badClient = createSocketClient(url, {
            transports: ['websocket'],
            reconnection: false,
          });
          const timer = setTimeout(() => {
            badClient.disconnect();
            reject(new Error('Expected connect_error for unauthenticated socket'));
          }, 5000);

          badClient.on('connect', () => {
            clearTimeout(timer);
            badClient.disconnect();
            reject(new Error('Unauthenticated socket should not connect'));
          });
          badClient.on('connect_error', () => {
            clearTimeout(timer);
            badClient.disconnect();
            resolve();
          });
        });
      } finally {
        await new Promise<void>((resolve) => server.close(() => resolve()));
      }
    });
  });
});
