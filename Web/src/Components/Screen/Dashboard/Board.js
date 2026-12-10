import React from 'react';
import TeamBoard from './TeamBoard';

/** Team board: only the board (each recruiter's candidates with role and time), with a Full screen button. */
export default function Board() {
  return (
    <div className="w-full max-w-[1180px] mx-auto">
      <TeamBoard page />
    </div>
  );
}
