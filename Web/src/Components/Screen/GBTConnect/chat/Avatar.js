import React from 'react';
import { Users, Megaphone } from 'lucide-react';
import { initials, avatarColor } from './format';
import { useUserPhoto } from '../../../Utils/userPhotos';

const SIZES = { xs: 'w-5 h-5 text-[9px]', sm: 'w-8 h-8 text-xs', md: 'w-10 h-10 text-sm', lg: 'w-12 h-12 text-base', xl: 'w-20 h-20 text-2xl' };

/** A person's profile photo, or their initials until they upload one; groups and announcements get an icon.
    Optional online dot. userId finds the photo; without it the name does (when only one person has that name). */
export default function Avatar({ name, userId, type = 'direct', online = false, size = 'md', square = false }) {
  const found = useUserPhoto(userId, name);
  const photo = type === 'group' || type === 'broadcast' ? '' : found;
  const cls = SIZES[size] || SIZES.md;
  const iconSize = size === 'xl' ? 32 : size === 'sm' || size === 'xs' ? 12 : 18;
  return (
    <span className="relative inline-flex shrink-0">
      {photo ? <img src={photo} alt="" className={`${cls} ${square ? 'rounded-lg' : 'rounded-full'} object-cover select-none`} draggable={false} /> : (
      <span
        className={`${cls} ${square ? 'rounded-lg' : 'rounded-full'} flex items-center justify-center font-semibold select-none ${type === 'broadcast'
          ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/60 dark:text-amber-200'
          : avatarColor(name)
          }`}
        aria-hidden="true"
      >
        {type === 'group' ? <Users size={iconSize} /> : type === 'broadcast' ? <Megaphone size={iconSize} /> : initials(name)}
      </span>
      )}
      {online && (
        <span className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-slate-900" aria-label="online" />
      )}
    </span>
  );
}
