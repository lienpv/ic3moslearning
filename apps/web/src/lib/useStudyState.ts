import {useEffect,useReducer} from 'react';
import type {StudyClient} from './studyClient';
export function useStudyState(client:StudyClient){const [,refresh]=useReducer(n=>n+1,0);useEffect(()=>client.subscribe(()=>refresh()),[client]);return client.view();}
