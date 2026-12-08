import { redirect } from 'next/navigation';

export default function ClientUploadRedirect() {
  redirect('/client/dashboard');
}
