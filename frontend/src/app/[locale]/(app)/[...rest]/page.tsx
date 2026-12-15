import { notFound } from 'next/navigation';

/** Unknown app paths render the translated not-found page (after the session check). */
export default function CatchAll() {
  notFound();
}
