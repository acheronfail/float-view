// Run serially in one process so each scenario contributes to the final check.
import { after } from 'node:test';
import { assertAllScenariosRan } from '../src/method-coverage.ts';
import './contract.test.ts';
import './methods.direct.ts';
import './bms-configuration.direct.ts';
import './bms-routing.direct.ts';
import './remote-tilt.direct.ts';
import './speed-calibration.test.ts';

after(assertAllScenariosRan);
