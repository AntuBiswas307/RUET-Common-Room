import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { app } from '../src/index';
import { connectDatabase, disconnectDatabase } from '../src/config/database';
import { User, IUser } from '../src/models/User';
import { Conversation, IConversation } from '../src/models/Conversation';
import { Message } from '../src/models/Message';
import { Notification } from '../src/models/Notification';

const USER_M_EMAIL = '1803051@student.ruet.ac.bd';
const USER_N_EMAIL = '1803052@student.ruet.ac.bd';
const USER_O_EMAIL = '1803053@student.ruet.ac.bd';
const USER_P_EMAIL = '1803054@student.ruet.ac.bd';

describe('Chat Management, Unread Counts & Smart Grouped Notifications', () => {
  let userM: IUser;
  let userN: IUser;
  let userO: IUser;
  let userP: IUser;
  let cookieM: string;
  let cookieN: string;
  let cookieO: string;
  let cookieP: string;

  beforeAll(async () => {
    await connectDatabase();
    await User.deleteMany({
      email: { $in: [USER_M_EMAIL, USER_N_EMAIL, USER_O_EMAIL, USER_P_EMAIL] },
    });

    userM = await User.create({
      email: USER_M_EMAIL,
      displayName: 'Mahir Chowdhury',
      department: 'CSE',
      series: '18',
      role: 'student',
      isProfileComplete: true,
      authProvider: 'email_otp',
    });

    userN = await User.create({
      email: USER_N_EMAIL,
      displayName: 'Nusrat Jahan',
      department: 'EEE',
      series: '18',
      role: 'student',
      isProfileComplete: true,
      authProvider: 'email_otp',
    });

    userO = await User.create({
      email: USER_O_EMAIL,
      displayName: 'Omar Faruk',
      department: 'ME',
      series: '18',
      role: 'student',
      isProfileComplete: true,
      authProvider: 'email_otp',
    });

    userP = await User.create({
      email: USER_P_EMAIL,
      displayName: 'Pavel Ahmed',
      department: 'CE',
      series: '18',
      role: 'student',
      isProfileComplete: true,
      authProvider: 'email_otp',
    });

    const secret = process.env.JWT_SECRET || 'test_secret_32_characters_long_for_tests!';
    cookieM = `ruet_session=${jwt.sign({ id: userM._id.toString(), email: userM.email, role: userM.role }, secret, { expiresIn: '7d' })}`;
    cookieN = `ruet_session=${jwt.sign({ id: userN._id.toString(), email: userN.email, role: userN.role }, secret, { expiresIn: '7d' })}`;
    cookieO = `ruet_session=${jwt.sign({ id: userO._id.toString(), email: userO.email, role: userO.role }, secret, { expiresIn: '7d' })}`;
    cookieP = `ruet_session=${jwt.sign({ id: userP._id.toString(), email: userP.email, role: userP.role }, secret, { expiresIn: '7d' })}`;

    await Conversation.deleteMany({
      participants: { $in: [userM._id, userN._id, userO._id, userP._id] },
    });
    await Message.deleteMany({
      sender: { $in: [userM._id, userN._id, userO._id, userP._id] },
    });
    await Notification.deleteMany({
      recipient: { $in: [userM._id, userN._id, userO._id, userP._id] },
    });
  });

  afterAll(async () => {
    await Conversation.deleteMany({
      participants: { $in: [userM._id, userN._id, userO._id, userP._id] },
    });
    await Message.deleteMany({
      sender: { $in: [userM._id, userN._id, userO._id, userP._id] },
    });
    await Notification.deleteMany({
      recipient: { $in: [userM._id, userN._id, userO._id, userP._id] },
    });
    await User.deleteMany({
      email: { $in: [USER_M_EMAIL, USER_N_EMAIL, USER_O_EMAIL, USER_P_EMAIL] },
    });
    await disconnectDatabase();
  });

  describe('1. Unread Message Badge: Total Unread Messages Calculation', () => {
    let convNM: string;
    let convOM: string;

    it('should initially have 0 unread messages for User M', async () => {
      const res = await request(app)
        .get('/api/conversations/unread-count')
        .set('Cookie', cookieM);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.unreadCount).toBe(0);
    });

    it('10 unread from User N + 5 unread from User O should produce badge count of 15 (not 2)', async () => {
      // Create conversation between User N and User M
      const resConv1 = await request(app)
        .post('/api/conversations')
        .set('Cookie', cookieN)
        .send({ recipientId: userM._id.toString() });
      expect(resConv1.status).toBe(200);
      convNM = resConv1.body.data.conversation.id;

      // User N sends 10 messages to User M
      for (let i = 1; i <= 10; i++) {
        await request(app)
          .post(`/api/conversations/${convNM}/messages`)
          .set('Cookie', cookieN)
          .send({ content: `Message ${i} from User N` });
      }

      // Create conversation between User O and User M
      const resConv2 = await request(app)
        .post('/api/conversations')
        .set('Cookie', cookieO)
        .send({ recipientId: userM._id.toString() });
      expect(resConv2.status).toBe(200);
      convOM = resConv2.body.data.conversation.id;

      // User O sends 5 messages to User M
      for (let i = 1; i <= 5; i++) {
        await request(app)
          .post(`/api/conversations/${convOM}/messages`)
          .set('Cookie', cookieO)
          .send({ content: `Message ${i} from User O` });
      }

      // User M checks total unread message count
      const resCount = await request(app)
        .get('/api/conversations/unread-count')
        .set('Cookie', cookieM);
      expect(resCount.status).toBe(200);
      expect(resCount.body.data.unreadCount).toBe(15);

      // Refresh / repeat call returns the exact same count without double-counting
      const resCount2 = await request(app)
        .get('/api/conversations/unread-count')
        .set('Cookie', cookieM);
      expect(resCount2.body.data.unreadCount).toBe(15);
    }, 30000);

    it('reading conversation OM reduces the unread count accurately from 15 to 10', async () => {
      const resRead = await request(app)
        .post(`/api/conversations/${convOM}/read`)
        .set('Cookie', cookieM);
      expect(resRead.status).toBe(200);

      const resCount = await request(app)
        .get('/api/conversations/unread-count')
        .set('Cookie', cookieM);
      expect(resCount.body.data.unreadCount).toBe(10);
    });

    it('own outgoing messages do not increment own unread message count', async () => {
      await request(app)
        .post(`/api/conversations/${convNM}/messages`)
        .set('Cookie', cookieM)
        .send({ content: 'Reply from User M to User N' });

      const resCount = await request(app)
        .get('/api/conversations/unread-count')
        .set('Cookie', cookieM);
      // User M still only has 10 unread incoming messages from N
      expect(resCount.body.data.unreadCount).toBe(10);
    });
  });

  describe('2. Grouped In-App Notifications for Messages', () => {
    let convPM: string;

    it('10 messages from User N should produce exactly ONE grouped notification item for User M', async () => {
      const notifsRes = await request(app)
        .get('/api/notifications')
        .set('Cookie', cookieM);
      expect(notifsRes.status).toBe(200);

      const msgNotifsFromN = notifsRes.body.data.notifications.filter(
        (n: any) => n.type === 'message_received' && n.actor?.id === userN._id.toString()
      );
      // Exactly 1 grouped notification item
      expect(msgNotifsFromN).toHaveLength(1);
      // Content does not expose private message content
      expect(msgNotifsFromN[0].content).not.toContain('Message 1 from User N');
      expect(msgNotifsFromN[0].isRead).toBe(false);
    });

    it('sending another message from User N refreshes timestamp and does NOT increase notification count', async () => {
      // Find conv between N and M
      const conv = await Conversation.findOne({ participants: { $all: [userN._id, userM._id] } });
      expect(conv).toBeDefined();

      const beforeNotifs = await request(app)
        .get('/api/notifications')
        .set('Cookie', cookieM);
      const beforeCount = beforeNotifs.body.data.unreadCount;

      // User N sends another message
      await request(app)
        .post(`/api/conversations/${conv!._id}/messages`)
        .set('Cookie', cookieN)
        .send({ content: 'Yet another message from N' });

      const afterNotifs = await request(app)
        .get('/api/notifications')
        .set('Cookie', cookieM);
      // Unread notification count must NOT increase because the grouped item was already unread
      expect(afterNotifs.body.data.unreadCount).toBe(beforeCount);

      const msgNotifsFromN = afterNotifs.body.data.notifications.filter(
        (n: any) => n.type === 'message_received' && n.actor?.id === userN._id.toString()
      );
      expect(msgNotifsFromN).toHaveLength(1);
    });

    it('reading the conversation marks the message notification as read', async () => {
      const conv = await Conversation.findOne({ participants: { $all: [userN._id, userM._id] } });
      const beforeNotifs = await request(app)
        .get('/api/notifications')
        .set('Cookie', cookieM);
      const beforeCount = beforeNotifs.body.data.unreadCount;

      // User M marks conversation as read
      await request(app)
        .post(`/api/conversations/${conv!._id}/read`)
        .set('Cookie', cookieM);

      const afterNotifs = await request(app)
        .get('/api/notifications')
        .set('Cookie', cookieM);
      // Notification count decrements
      expect(afterNotifs.body.data.unreadCount).toBe(Math.max(0, beforeCount - 1));

      const notif = afterNotifs.body.data.notifications.find(
        (n: any) => n.type === 'message_received' && n.entityId === conv!._id.toString()
      );
      expect(notif.isRead).toBe(true);
    });

    it('new incoming message to a previously read conversation reactivates the notification item', async () => {
      const conv = await Conversation.findOne({ participants: { $all: [userN._id, userM._id] } });
      const beforeNotifs = await request(app)
        .get('/api/notifications')
        .set('Cookie', cookieM);
      const beforeCount = beforeNotifs.body.data.unreadCount;

      // User N sends a fresh message
      await request(app)
        .post(`/api/conversations/${conv!._id}/messages`)
        .set('Cookie', cookieN)
        .send({ content: 'Fresh message after you read' });

      const afterNotifs = await request(app)
        .get('/api/notifications')
        .set('Cookie', cookieM);
      // Notification count increments by 1
      expect(afterNotifs.body.data.unreadCount).toBe(beforeCount + 1);

      const msgNotifs = afterNotifs.body.data.notifications.filter(
        (n: any) => n.type === 'message_received' && n.entityId === conv!._id.toString()
      );
      expect(msgNotifs).toHaveLength(1);
      expect(msgNotifs[0].isRead).toBe(false);
    });
  });

  describe('3. Muting Notifications (Per-User, Persistent)', () => {
    let convNM: string;

    beforeAll(async () => {
      const conv = await Conversation.findOne({ participants: { $all: [userN._id, userM._id] } });
      convNM = conv!._id.toString();
    });

    it('User M mutes conversation with User N', async () => {
      const res = await request(app)
        .post(`/api/conversations/${convNM}/mute`)
        .set('Cookie', cookieM)
        .send({ muted: true });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.isMuted).toBe(true);

      // Verify conversation in list shows isMuted: true for User M
      const listResM = await request(app)
        .get('/api/conversations')
        .set('Cookie', cookieM);
      const convItemM = listResM.body.data.conversations.find((c: any) => c.id === convNM);
      expect(convItemM.isMuted).toBe(true);

      // Verify muting for User M does NOT mute for User N
      const listResN = await request(app)
        .get('/api/conversations')
        .set('Cookie', cookieN);
      const convItemN = listResN.body.data.conversations.find((c: any) => c.id === convNM);
      expect(convItemN.isMuted).toBe(false);
    });

    it('muted conversation suppresses in-app notifications while preserving unread message counts', async () => {
      // Mark existing notifications as read for clean test
      await request(app).patch('/api/notifications/read-all').set('Cookie', cookieM);

      const notifsBefore = await request(app)
        .get('/api/notifications')
        .set('Cookie', cookieM);
      const notifCountBefore = notifsBefore.body.data.unreadCount;

      const unreadCountBefore = (
        await request(app).get('/api/conversations/unread-count').set('Cookie', cookieM)
      ).body.data.unreadCount;

      // User N sends a new message to muted chat
      await request(app)
        .post(`/api/conversations/${convNM}/messages`)
        .set('Cookie', cookieN)
        .send({ content: 'Message while muted' });

      // In-app notification must NOT be created/bumped for User M
      const notifsAfter = await request(app)
        .get('/api/notifications')
        .set('Cookie', cookieM);
      expect(notifsAfter.body.data.unreadCount).toBe(notifCountBefore);

      // Unread messages count MUST still increase by 1
      const unreadCountAfter = (
        await request(app).get('/api/conversations/unread-count').set('Cookie', cookieM)
      ).body.data.unreadCount;
      expect(unreadCountAfter).toBe(unreadCountBefore + 1);
    });

    it('User M unmutes conversation with User N', async () => {
      const res = await request(app)
        .post(`/api/conversations/${convNM}/mute`)
        .set('Cookie', cookieM)
        .send({ muted: false });

      expect(res.status).toBe(200);
      expect(res.body.data.isMuted).toBe(false);
    });
  });

  describe('4. Delete Chat (Per-User) and Reappearance on New Message', () => {
    let convPM: string;

    beforeAll(async () => {
      const res = await request(app)
        .post('/api/conversations')
        .set('Cookie', cookieP)
        .send({ recipientId: userM._id.toString() });
      convPM = res.body.data.conversation.id;

      await request(app)
        .post(`/api/conversations/${convPM}/messages`)
        .set('Cookie', cookieP)
        .send({ content: 'Hello User M from User P' });
    });

    it('User M deletes chat with User P', async () => {
      const res = await request(app)
        .delete(`/api/conversations/${convPM}`)
        .set('Cookie', cookieM);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);

      // Chat is absent from User M list
      const listM = await request(app).get('/api/conversations').set('Cookie', cookieM);
      expect(listM.body.data.conversations.some((c: any) => c.id === convPM)).toBe(false);

      // Chat is STILL present in User P list (other participant not affected)
      const listP = await request(app).get('/api/conversations').set('Cookie', cookieP);
      expect(listP.body.data.conversations.some((c: any) => c.id === convPM)).toBe(true);
    });

    it('reopening a deleted chat via New Chat does not expose previous messages to the deleting user', async () => {
      // User M starts/reopens conversation with User P via New Chat
      const reopenRes = await request(app)
        .post('/api/conversations')
        .set('Cookie', cookieM)
        .send({ recipientId: userP._id.toString() });
      expect(reopenRes.status).toBe(200);
      expect(reopenRes.body.data.conversation.lastMessage).toBeUndefined();

      // Old messages from before deletion are hidden from User M
      const msgsM = await request(app)
        .get(`/api/conversations/${convPM}/messages`)
        .set('Cookie', cookieM);
      expect(msgsM.status).toBe(200);
      expect(msgsM.body.data.messages).toHaveLength(0);

      // User P still sees their full message history untouched
      const msgsP = await request(app)
        .get(`/api/conversations/${convPM}/messages`)
        .set('Cookie', cookieP);
      expect(msgsP.status).toBe(200);
      expect(msgsP.body.data.messages.length).toBeGreaterThanOrEqual(1);

      // User M sends a fresh message after reopening; it restores the conversation for M with ONLY the new message
      const sendRes = await request(app)
        .post(`/api/conversations/${convPM}/messages`)
        .set('Cookie', cookieM)
        .send({ content: 'Fresh start after deleting' });
      expect(sendRes.status).toBe(201);

      const listM = await request(app).get('/api/conversations').set('Cookie', cookieM);
      expect(listM.body.data.conversations.some((c: any) => c.id === convPM)).toBe(true);

      const msgsMAfter = await request(app)
        .get(`/api/conversations/${convPM}/messages`)
        .set('Cookie', cookieM);
      expect(msgsMAfter.body.data.messages).toHaveLength(1);
      expect(msgsMAfter.body.data.messages[0].content).toBe('Fresh start after deleting');
    });

    it('chat reappears in User M list when User P sends a new message (showing only messages after deletion)', async () => {
      await request(app)
        .delete(`/api/conversations/${convPM}`)
        .set('Cookie', cookieM);

      await new Promise((r) => setTimeout(r, 25));

      await request(app)
        .post(`/api/conversations/${convPM}/messages`)
        .set('Cookie', cookieP)
        .send({ content: 'Are you there M?' });

      const listM = await request(app).get('/api/conversations').set('Cookie', cookieM);
      expect(listM.body.data.conversations.some((c: any) => c.id === convPM)).toBe(true);

      const msgsM = await request(app)
        .get(`/api/conversations/${convPM}/messages`)
        .set('Cookie', cookieM);
      expect(msgsM.body.data.messages).toHaveLength(1);
      expect(msgsM.body.data.messages[0].content).toBe('Are you there M?');
    });
  });

  describe('5. Delete All Chats and Mark All Chats as Read', () => {
    it('mark all chats as read resets unread message count to 0', async () => {
      const res = await request(app)
        .post('/api/conversations/read-all')
        .set('Cookie', cookieM);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.unreadCount).toBe(0);

      const checkCount = await request(app)
        .get('/api/conversations/unread-count')
        .set('Cookie', cookieM);
      expect(checkCount.body.data.unreadCount).toBe(0);
    });

    it('delete all chats removes all conversations from User M list but preserves other users data', async () => {
      const res = await request(app)
        .delete('/api/conversations')
        .set('Cookie', cookieM);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);

      // User M list is completely empty
      const listM = await request(app).get('/api/conversations').set('Cookie', cookieM);
      expect(listM.body.data.conversations).toHaveLength(0);

      // User N list is NOT emptied (their history is preserved)
      const listN = await request(app).get('/api/conversations').set('Cookie', cookieN);
      expect(listN.body.data.conversations.length).toBeGreaterThan(0);
    });
  });

  describe('6. Security & Object-Level Authorization', () => {
    it('unauthenticated requests to management endpoints are rejected (401)', async () => {
      const res1 = await request(app).get('/api/conversations/unread-count');
      expect(res1.status).toBe(401);

      const res2 = await request(app).post('/api/conversations/read-all');
      expect(res2.status).toBe(401);

      const res3 = await request(app).delete('/api/conversations');
      expect(res3.status).toBe(401);
    });

    it('student cannot mute or delete a conversation they are not a participant in (403)', async () => {
      // Find a conversation between User N and User P (where User M is NOT a participant)
      const convNP = await Conversation.create({
        participants: [userN._id, userP._id],
        unreadCounts: {},
      });

      const resMute = await request(app)
        .post(`/api/conversations/${convNP._id}/mute`)
        .set('Cookie', cookieM)
        .send({ muted: true });
      expect(resMute.status).toBe(403);

      const resDelete = await request(app)
        .delete(`/api/conversations/${convNP._id}`)
        .set('Cookie', cookieM);
      expect(resDelete.status).toBe(403);
    });
  });
});
