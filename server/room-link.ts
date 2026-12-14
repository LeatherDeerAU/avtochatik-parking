import {openClub} from './club.ts';
import {configuredOrigin} from './origin.ts';
const port=Number(process.env.PORT??4320);
if(!Number.isInteger(port)||port<1||port>65535)throw Error('Invalid PORT');
const origin=configuredOrigin()?.origin??'http://127.0.0.1:'+port;
const {code,expires,remaining}=openClub().issueRoom();
console.log(origin+'/?online=1#room='+code);
console.log(new Date(expires).toISOString(),remaining);
