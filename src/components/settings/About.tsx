import { Row } from './rows';

// (a line doesn't break at a word joiner, nor beside it)
const LICENSE = 'BSD 3\u2060-\u2060Clause';

export const About = () => (
  <>
    <Row
      name="Cadence Quest"
      say={`A free, open-source hobby project, under the ${LICENSE} license. It isn't affiliated with or endorsed by Zwift, Wahoo, Strava or any other company; their names only say which devices and services it works with.`}
    >
      <div className="set-buttons">
        <a className="press" href="https://github.com/svantreeck/cycling" target="_blank" rel="noreferrer">
          Source on GitHub
        </a>
      </div>
    </Row>
    <Row name="Before you train hard" say="Training guidance here is general information, not medical advice. Check with a doctor first." />
    <Row name="Its letters" say="They're Archivo, by Omnibus-Type, under the SIL Open Font License." />
  </>
);
