import { Navigate } from 'react-router-dom';
import { useAuth, homeFor } from '../auth.jsx';

const SERVICES = [
  ['Water supply', 'Dry taps, burst pipes, dirty water, sewer overflows'],
  ['Electricity', 'Outages, faulty lines, broken streetlights'],
  ['Roads', 'Potholes, blocked drains, flooding'],
  ['Waste collection', 'Missed collections, illegal dumping'],
  ['Public facilities', 'Markets, clinics, schools, public toilets'],
  ['Other services', 'Other approved community services'],
];

export default function Home() {
  const { user } = useAuth();
  if (user) return <Navigate to={homeFor(user.role)} replace />;

  return (
    <div className="home">
      <section className="hero">
        <div className="hero-inner">
          <h1>Report a public service problem. Follow it until it’s fixed.</h1>
          <p className="lead">
            Tell the responsible service unit about water, power, road, waste or facility problems in your area.
            Add a photo and location, get a reference number, and receive updates as your report moves forward.
          </p>
        </div>
      </section>

      <section className="page">
        <h2>How it works</h2>
        <ol className="steps">
          <li><strong>Describe the problem.</strong> Choose a service, add a title, details and optional photos or a short video.</li>
          <li><strong>Mark the location.</strong> Use your GPS (only if you allow it), drop a pin, or type the area name.</li>
          <li><strong>Get a reference number.</strong> Your report is routed to the right unit and you can track every status change.</li>
        </ol>

        <h2>What you can report</h2>
        <div className="service-grid">
          {SERVICES.map(([t, d]) => (
            <div key={t} className="service-card"><h3>{t}</h3><p>{d}</p></div>
          ))}
        </div>

        <h2>Your privacy</h2>
        <div className="card prose">
          <p>We only ask for what is needed to handle your report: your name, an email address to sign in, and optionally a phone number. We never ask for your NRC number.</p>
          <p>Only you and the officers in the unit handling your report can see your name, contact details and evidence. Dashboards show totals and approximate areas only — never who reported what.</p>
          <p>This is a student pilot. Submitting a report here does not guarantee it will be resolved by any date, and it does not replace official channels.</p>
        </div>
      </section>
    </div>
  );
}
