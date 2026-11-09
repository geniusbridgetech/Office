import React from 'react';
import { Badge } from '../../Utils/ui';
import { stageById } from './pipelineConfig';

const STAGE_TONE = {
  SALES: 'neutral', COMPLIANCE: 'amber', RESUME: 'blue', MARKETING: 'brand', PLACED: 'green', COMPLETED: 'green', DROPPED: 'red',
};

export default function StageBadge({ stage }) {
  return <Badge tone={STAGE_TONE[stage] || 'neutral'}>{stageById(stage).label}</Badge>;
}
