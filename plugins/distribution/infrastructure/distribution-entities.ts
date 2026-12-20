import { AssignmentRuleEntity } from './assignment-rule.entity';
import { AssignmentSettingsEntity } from './assignment-settings.entity';

/** Every table distribution owns (D4405, D4406); the plugin registers exactly these. */
export const DISTRIBUTION_ENTITIES = [AssignmentSettingsEntity, AssignmentRuleEntity];
