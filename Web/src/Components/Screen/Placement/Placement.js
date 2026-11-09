import React from 'react';
import Pipeline from '../Pipeline/Pipeline';

/** Placements = pipeline candidates who got a job (placement agreement, fee and background check). */
export default function Placement() {
  return (
    <Pipeline
      initialStage="PLACED"
      title="Placements"
      subtitle="Candidates who got a job. Compliance signs the percentage agreement, records the placement fee and runs the background check."
    />
  );
}
