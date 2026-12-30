import { Mail, MessageCircle, Send } from 'lucide-react';
import type { Place, TravelOption } from '../types';
import { buildShareLinks } from '../lib/share';

/** Send the selected route by WhatsApp, Telegram or email. */
export function ShareRoute({
  option,
  landing,
  car,
  requestedAt,
}: {
  option: TravelOption;
  landing: Place;
  car: Place;
  requestedAt: string;
}) {
  const links = buildShareLinks(option, landing, car, requestedAt);

  return (
    <div className="share-route">
      <span className="share-route-label">Send this route</span>
      <div className="share-route-buttons">
        <a
          className="share-button"
          href={links.whatsapp}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Send this route by WhatsApp (${option.title})`}
        >
          <MessageCircle size={14} aria-hidden="true" /> WhatsApp
        </a>
        <a
          className="share-button"
          href={links.telegram}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Send this route by Telegram (${option.title})`}
        >
          <Send size={14} aria-hidden="true" /> Telegram
        </a>
        <a
          className="share-button"
          href={links.email}
          aria-label={`Send this route by email (${option.title})`}
        >
          <Mail size={14} aria-hidden="true" /> Email
        </a>
      </div>
    </div>
  );
}
