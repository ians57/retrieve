import { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import {
  CONTACT_EMAIL,
  CONTACT_LABEL,
  CONTACT_URL,
  LICENSE_URL,
  SOURCE_URL,
} from '../lib/contact';

type AboutDialogProps = {
  open: boolean;
  onClose: () => void;
};

export function AboutDialog({ open, onClose }: AboutDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      className="about-dialog"
      aria-labelledby="about-title"
      onClose={onClose}
      onClick={(event) => {
        if (event.target === dialogRef.current) onClose();
      }}
    >
      <div className="about-card">
        <div className="about-head">
          <div>
            <p className="about-kicker">Retrieve</p>
            <h2 id="about-title">About this app and its data</h2>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close">
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        <div className="about-body">
          <p>
            Retrieve is a free, open-source planning aid for paraglider pilots. It plans a way back to your
            car. It is not an emergency or navigation service.
          </p>

          <section>
            <h3>Bus and train times</h3>
            <p>
              Public transport comes from{' '}
              <a href="https://transitous.org/sources/" target="_blank" rel="noopener noreferrer">
                Transitous
              </a>
              , a community-run journey planner. It uses timetables and live updates where operators provide
              them. Some services, fares and disruptions may be missing. Check the operator’s own app or the
              station before you travel.
            </p>
          </section>

          <section>
            <h3>Taxi fare guide</h3>
            <p>
              The range is a rough guide from driving distance and time, not a quote. Licensed fares vary by
              area and time of day. Tolls, waiting time and extra charges are not included.
            </p>
          </section>

          <section>
            <h3>Maps and directions</h3>
            <p>
              Place search uses Photon. Driving and walking routes use OSRM. Map data and routing ©{' '}
              <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">
                OpenStreetMap
              </a>
              contributors. Map tiles are provided by the OpenStreetMap Foundation.
            </p>
          </section>

          <section>
            <h3>Open source and contact</h3>
            <p>
              Retrieve is not commercial. It is open source under the{' '}
              <a href={LICENSE_URL} target="_blank" rel="noopener noreferrer">
                MIT licence
              </a>
              . Read the code on{' '}
              <a href={SOURCE_URL} target="_blank" rel="noopener noreferrer">
                GitHub
              </a>
              .
            </p>
            <p>
              Transitous is free for open-source, non-commercial projects and asks for a contact address.
              Contact for this copy:{' '}
              <a href={CONTACT_URL} target="_blank" rel="noopener noreferrer">
                {CONTACT_LABEL}
              </a>
              {CONTACT_EMAIL ? (
                <>
                  {' '}
                  or <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
                </>
              ) : null}
              .
            </p>
          </section>
        </div>

        <div className="about-foot">
          <a href="https://transitous.org/sources/" target="_blank" rel="noopener noreferrer">
            Transitous data sources
          </a>
          <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">
            OpenStreetMap copyright
          </a>
          <a href="https://transitous.org/donate/" target="_blank" rel="noopener noreferrer">
            Support Transitous
          </a>
          <a href={SOURCE_URL} target="_blank" rel="noopener noreferrer">
            Source code
          </a>
          <a href={CONTACT_URL} target="_blank" rel="noopener noreferrer">
            Contact
          </a>
        </div>
      </div>
    </dialog>
  );
}
