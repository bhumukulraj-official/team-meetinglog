import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'MeetingLog — Call Notes and Tasks',
  description: 'Internal typed call records, follow-up tasks, board, and approved CSV export.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
