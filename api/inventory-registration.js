const admin = require('firebase-admin');
const { inventoryRegistration } = require('../server/inventory-registration.cjs');
function getApp(){
    const name='inventory-registration';
    const existing=admin.apps.find(app=>app.name===name);
    if(existing)return existing;
    const credentials=process.env.FIREBASE_ADMIN_CREDENTIALS?JSON.parse(process.env.FIREBASE_ADMIN_CREDENTIALS):{projectId:process.env.FIREBASE_PROJECT_ID,clientEmail:process.env.FIREBASE_CLIENT_EMAIL,privateKey:(process.env.FIREBASE_PRIVATE_KEY||'').replace(/\\n/g,'\n')};
    return admin.initializeApp({credential:admin.credential.cert(credentials)},name);
}
module.exports=async function handler(request,response){
    response.setHeader('Cache-Control','private, no-store');
    response.setHeader('X-Content-Type-Options','nosniff');
    if(request.method!=='POST'){response.setHeader('Allow','POST');return response.status(405).json({message:'Gunakan menu Tambah Produk Baru.'});}
    try{
        const token=String(request.headers.authorization||'').match(/^Bearer (.+)$/);
        if(!token)return response.status(401).json({message:'Silakan masuk kembali.'});
        const app=getApp();let user;
        try{user=await app.auth().verifyIdToken(token[1]);}catch(_){return response.status(401).json({message:'Sesi berakhir. Silakan masuk kembali.'});}
        const input=request.body;
        if(!input||typeof input!=='object'||Array.isArray(input)||JSON.stringify(input).length>16000)return response.status(400).json({message:'Permintaan tidak valid.'});
        const result=await inventoryRegistration({db:app.firestore(),userId:user.uid,input});
        return response.status(200).json(result);
    }catch(error){
        if(!error.status)console.error('Inventory registration error:',error.code||error.message);
        return response.status(error.status||500).json({message:error.status?error.message:'Status belum dapat dikonfirmasi. Coba ulang permintaan yang sama.'});
    }
};
