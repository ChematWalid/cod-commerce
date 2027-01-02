import { BUSINESS_TIME_ZONE, dayOf } from '@cod/shared';
import { useState } from 'react';

const todayHere = (): string => dayOf(new Date(), BUSINESS_TIME_ZONE);

export const useToday = (): string => useState(todayHere)[0];
