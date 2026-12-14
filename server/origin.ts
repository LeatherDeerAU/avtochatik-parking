// A separately managed TLS reverse proxy must preserve Host. Never infer an
// external address from arbitrary forwarded headers or invitation parameters.
export function configuredOrigin(value=process.env.CLUB_ORIGIN){
  if(!value)return null;
  const url=new URL(value);
  if(url.protocol!=='https:'||url.username||url.password||url.search||url.hash||url.pathname!=='/')
    throw Error('CLUB_ORIGIN must be an HTTPS origin without credentials or path');
  return url;
}

export function acceptsHost(host:string|undefined,port:number,external:URL|null){
  if(external)return host===external.host;
  return host==='127.0.0.1:'+port||host==='localhost:'+port;
}
