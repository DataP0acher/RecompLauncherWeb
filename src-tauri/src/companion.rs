// GPL-3.0-or-later. Desktop companion added 2026-12-19.
use super::{App, AppHandle, cached_catalog, install, uninstall, add_to_steam,
    get_catalog, setup_input_set, set_game_copy, set_update_copy, setup_inputs_run};
use tauri::Manager;
use axum::{Router, Json, extract::{State, Query}, response::Html, routing::{get,post}, body::Body, http::{HeaderMap, StatusCode}};
use serde_json::{json, Value};
use std::{path::Path, collections::HashMap, sync::Arc};
use tokio::io::AsyncWriteExt;
use http_body_util::BodyExt;

use std::net::{SocketAddr,Ipv4Addr};
use axum::{extract::{ConnectInfo,Request}, middleware::{self,Next},response::{IntoResponse,Response}};

#[derive(serde::Deserialize, Clone)]
#[serde(deny_unknown_fields)]
struct Policy {
    listen: Ipv4Addr,
    proxy: Ipv4Addr,
    origin: String,
    admin: String,
}

fn single<'a>(headers:&'a HeaderMap, name:&str)->Option<&'a str>{
    let mut values=headers.get_all(name).iter();
    let first=values.next()?.to_str().ok()?;
    if values.next().is_some() {return None}
    Some(first)
}
impl Policy {
    fn valid(&self)->bool {
        let Ok(uri)=self.origin.parse::<axum::http::Uri>() else {return false};
        let Some(authority)=uri.authority() else {return false};
        self.listen.is_private() && self.proxy.is_private() && self.listen!=self.proxy
            && !authority.as_str().contains('@') && !uri.host().unwrap_or("").is_empty()
            && self.origin==format!("https://{authority}")
            && !self.admin.is_empty() && self.admin.trim()==self.admin
            && self.admin.bytes().all(|b|b.is_ascii_graphic() && b!=b',')
    }
    fn allows(&self, peer:SocketAddr, h:&HeaderMap, post:bool)->bool {
        peer.ip()==self.proxy && single(h,"remote-user")==Some(self.admin.as_str())
            && (!post || (single(h,"origin")==Some(self.origin.as_str())
                && single(h,"x-recomp-request")==Some("1")))
    }
}
async fn authorize(State(policy):State<Policy>, ConnectInfo(peer):ConnectInfo<SocketAddr>,
    req:Request, next:Next)->Response {
    if !policy.allows(peer,req.headers(),req.method()!=axum::http::Method::GET) {
        return (StatusCode::FORBIDDEN,"Access denied by companion policy").into_response()
    }
    let mut response=next.run(req).await;
    response.headers_mut().insert("cache-control",axum::http::HeaderValue::from_static("no-store"));
    response.headers_mut().insert("x-content-type-options",axum::http::HeaderValue::from_static("nosniff"));
    response
}
#[derive(Clone)]
struct Server { app: AppHandle, lock: Arc<tokio::sync::Mutex<()>> }
pub fn start(app:AppHandle) {
    let Ok(exe)=std::env::current_exe() else {return};
    let config=exe.with_file_name("companion.json");
    if !config.exists(){return}
    let report=move |msg:&str|{
        let _=std::fs::write(exe.with_file_name("companion-status.txt"),msg);
    };
    let Some(policy)=std::fs::read(config).ok().and_then(|v|serde_json::from_slice::<Policy>(&v).ok()).filter(Policy::valid)
        else {report("Invalid companion.json. Listener disabled.");return};
    tauri::async_runtime::spawn(async move {
        let address=SocketAddr::from((policy.listen,47831));
        let routes=Router::new()
            .route("/",get(||async {([("x-frame-options","DENY"),("content-security-policy","default-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")],Html(include_str!("companion.html")))}))
            .route("/app.js",get(||async {([("content-type","text/javascript")],include_str!("companion.js"))}))
            .route("/api",post(api))
            .layer(middleware::from_fn_with_state(policy,authorize))
            .with_state(Server{app,lock:Default::default()});
        match tokio::net::TcpListener::bind(address).await {
            Ok(listener)=>{
                report(&format!("Listening on {address}"));
                let service=routes.into_make_service_with_connect_info::<SocketAddr>();
                if let Err(e)=axum::serve(listener,service).await {report(&e.to_string())}
            },
            Err(e)=>report(&format!("Companion unavailable: {e}"))
        }
    });
}
type Args=HashMap<String,String>;
fn key(s:&str)->bool {
    !s.is_empty() && s.len()<=100 && s.bytes().all(|b|b.is_ascii_alphanumeric() || b==b'-' || b==b'_')
}
async fn api(State(s):State<Server>,Query(q):Query<Args>,b:Body)
 -> Result<Json<Value>,(StatusCode,String)> {
    run(s,q,b).await.map(Json).map_err(|e|(StatusCode::BAD_REQUEST,e))
}
fn err(e:impl std::fmt::Display)->String{e.to_string()}
async fn upload(dir:&Path,name:&str,mut body:Body,reserve:u64)->Result<String,String>{
    let ext=name.rsplit_once('.').map(|p|p.1).unwrap_or("");
    if !key(ext)||ext.len()>12 {return Err("Missing or invalid file extension".into())}
    std::fs::create_dir_all(dir).map_err(err)?;
    let tmp=tempfile::Builder::new().prefix("input-").suffix(&format!(".{ext}")).tempfile_in(dir).map_err(err)?;
    let mut file=tokio::fs::File::from_std(tmp.reopen().map_err(err)?);
    let mut size=0u64;
    let mut next_check=0;
    while let Some(frame)=tokio::time::timeout(std::time::Duration::from_secs(90),body.frame()).await.map_err(|_|"Upload stalled")? {
        if let Ok(data)=frame.map_err(err)?.into_data(){
            size+=data.len() as u64;
            if size>64u64<<30 {return Err("64 GiB limit".into())}
            if size>=next_check {
                let free=super::manage::free_space(dir).ok_or("Cannot determine free space")?;
                if free < reserve+(64u64<<20) {return Err("Keep 10 GiB free for setup".into())}
                next_check=size+(64u64<<20);
            }
            file.write_all(&data).await.map_err(err)?;
        }
    }
    if size==0{return Err("Empty upload".into())}
    file.flush().await.map_err(err)?;
    drop(file);
    let (_,path)=tmp.keep().map_err(err)?;
    Ok(path.to_string_lossy().into_owned())
}
async fn run(s:Server,q:Args,b:Body)->Result<Value,String>{
    let val=|k:&str|q.get(k).map(String::as_str).unwrap_or("");
    let app=&s.app;
    let st=app.state::<App>();
    let op=val("op");
    if op=="refresh" {get_catalog(app.clone(),st,true).await.map_err(err)?;return Ok(json!("Catalog updated"))}
    let cat=cached_catalog(&st);
    let entries=cat["apps"].as_array().ok_or("Refresh the catalog first")?;
    let root=st.lib.lock().unwrap().settings.library_dir.clone();
    if !root.is_absolute(){return Err("Choose a library folder in the desktop settings".into())}
    let base=root.join("Consoles");
    if op=="list" {
        let free=super::manage::free_space(&root);
        let lib=st.lib.lock().unwrap();
        let games:Vec<Value>=entries.iter().map(|a|{
            let id=a["id"].as_str().unwrap_or("");
            let path=lib.installed.get(id).map(|g|&g.path);
            let group=path.and_then(|p|p.strip_prefix(&base).ok()).and_then(|p|p.iter().next()).and_then(|v|v.to_str());
            json!({"id":id,"name":a["name"],"path":path,"group":group,"platform":a["console"]})
        }).collect();
        return Ok(json!({"games":games,"root":base,"free":free}))
    }
    let _guard=s.lock.try_lock().map_err(|_|"Another operation is running")?;
    let id=val("id").to_owned();
    if !key(&id)||!entries.iter().any(|a|a["id"]==id.as_str()){return Err("Invalid catalog ID".into())}
    let group=val("group");
    if !key(group)||group.len()>32{return Err("Use a short console code".into())}
    let folder=base.join(group);
    let existing=st.lib.lock().unwrap().installed.get(&id).map(|g|g.path.clone());
    if op=="install" {
        if existing.is_some(){return Err("Already installed".into())}
        let dest=folder.join("Games");
        std::fs::create_dir_all(&dest).map_err(err)?;
        install(app.clone(),st,id,Some(dest.to_string_lossy().into_owned()),None,None).await.map_err(err)?;
        return Ok(json!("Install request completed"))
    }
    let path=existing.ok_or("Install first")?;
    match op {
        "steam"=> {
            let result=add_to_steam(st,id,false).await.map_err(err)?;
            if result=="steam_running"{return Err("Exit Steam on the host and retry. This will end any active stream.".into())}
            Ok(json!(format!("Steam response: {result}. Start Steam and check Big Picture.")))
        },
        "remove"=> {
            if !path.starts_with(folder.join("Games")){return Err("Manage legacy installs on the desktop".into())}
            uninstall(st,id,true,Some(true)).map_err(err)?;
            Ok(json!("Uninstalled. Uploaded files retained."))
        },
        "setup"=>{setup_inputs_run(app.clone(),st,id,None).map_err(err)?;Ok(json!("Setup requested. Check desktop for progress."))},
        "upload"=>{
            if path.starts_with(&base) && !path.starts_with(folder.join("Games")) {return Err("Console does not match installation".into())}
            let dir=folder.join("Inputs").join(format!("game-{id}"));
            let file=upload(&dir,val("name"),b,10u64<<30).await?;
            let result=match val("role"){
                "game"=>set_game_copy(st,id,file.clone(),None),
                "update"=>set_update_copy(st,id,file.clone(),None),
                other=>setup_input_set(st,id,other.into(),Some(file.clone()),None)
            };
            if let Err(e)=result {let _=std::fs::remove_file(file);return Err(err(e))}
            Ok(json!(format!("Registered {file}")))
        },
        _=>Err("Unknown operation".into())
    }
}
#[cfg(test)]
mod tests{
    use super::*;
    fn policy()->Policy {
        Policy{listen:Ipv4Addr::new(10,0,0,2),proxy:Ipv4Addr::new(10,0,0,3),origin:"https://games.example.org".into(),admin:"alice".into()}
    }
    #[test] fn forwarded_access(){
        let p=policy();
        assert!(p.valid());
        let peer=SocketAddr::from((p.proxy,6000));
        let mut h=HeaderMap::new();
        assert!(!p.allows(peer,&h,false));
        h.insert("remote-user","alice".parse().unwrap());
        assert!(p.allows(peer,&h,false));
        h.insert("x-forwarded-for","10.0.0.3".parse().unwrap());
        assert!(!p.allows(SocketAddr::from((p.listen,6000)),&h,false));
        assert!(!p.allows(peer,&h,true));
        h.insert("x-recomp-request","1".parse().unwrap());
        h.insert("origin","https://other.example.org".parse().unwrap());
        assert!(!p.allows(peer,&h,true));
        h.insert("origin",p.origin.parse().unwrap());
        assert!(p.allows(peer,&h,true));
        h.append("remote-user","alice".parse().unwrap());
        assert!(!p.allows(peer,&h,true));
        h.insert("remote-user","bob".parse().unwrap());
        assert!(!p.allows(peer,&h,true));
    }
    #[test] fn invalid_config(){
        let mut p=policy();
        p.listen=Ipv4Addr::UNSPECIFIED;
        assert!(!p.valid());
        p=policy();
        p.origin="http://games.example.org".into();
        assert!(!p.valid());
    }
    #[test] fn paths(){for bad in ["","..","../x","a/b","a\\b","C:"]{assert!(!key(bad))}assert!(key("Xbox-360"))}
    #[tokio::test] async fn files(){
        let d=tempfile::tempdir().unwrap();
        assert!(upload(d.path(),"x.iso",Body::empty(),0).await.is_err());
        assert_eq!(d.path().read_dir().unwrap().count(),0);
        let p=upload(d.path(),"../../x.iso",Body::from("data"),0).await.unwrap();
        assert_eq!(Path::new(&p).parent(),Some(d.path()));
        assert_eq!(std::fs::read(p).unwrap(),b"data");
    }
}
