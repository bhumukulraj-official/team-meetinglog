import { CallDetailScreen } from '@/components/CallDetailScreen';

export default async function CallDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <CallDetailScreen callId={id} />;
}
