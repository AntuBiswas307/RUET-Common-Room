import { ModerationDashboard } from '../../components/ModerationDashboard';

export const metadata = {
  title: 'Moderation Dashboard | RUET Common Room',
  description: 'Designated Super Admin moderation dashboard and content report queue.',
};

export default function AdminPage() {
  return <ModerationDashboard />;
}
