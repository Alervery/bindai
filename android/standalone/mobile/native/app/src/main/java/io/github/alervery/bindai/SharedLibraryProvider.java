package io.github.alervery.bindai;

import android.content.ContentProvider;
import android.content.ContentProviderOperation;
import android.content.ContentProviderResult;
import android.content.ContentValues;
import android.content.res.AssetFileDescriptor;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.database.Cursor;
import android.net.Uri;
import android.os.Binder;
import android.os.Build;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.os.ParcelFileDescriptor;
import android.os.Process;
import java.io.FileNotFoundException;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONObject;

/** Optional same-device record exchange, protected by explicit runtime authorization. */
public final class SharedLibraryProvider extends ContentProvider {
    private final ExecutorService exchanges=Executors.newFixedThreadPool(2);
    private Store store;
    @Override public boolean onCreate(){store=Store.get(getContext());return true;}
    private void authenticate(){LocalSharing.authenticate(getContext(),Binder.getCallingUid());}
    private UnsupportedOperationException unsupported(){authenticate();return new UnsupportedOperationException("仅支持学习库 exchange 调用");}
    @Override public Bundle call(String method,String arg,Bundle extras) {
        authenticate();if(!"exchange".equals(method))throw new UnsupportedOperationException("仅支持学习库 exchange 调用");
        ParcelFileDescriptor[] pair=null;
        try {
            pair=ParcelFileDescriptor.createReliableSocketPair();final ParcelFileDescriptor worker=pair[1];final int caller=Binder.getCallingUid();
            exchanges.execute(()->serve(worker,caller));Bundle result=new Bundle();result.putParcelable("fd",pair[0]);return result;
        }catch(Exception failure){if(pair!=null)for(ParcelFileDescriptor fd:pair)try{fd.close();}catch(Exception ignored){}throw new IllegalStateException("学习库连接失败，请重试");}
    }
    private void serve(ParcelFileDescriptor socket,int caller) {
        try(ParcelFileDescriptor.AutoCloseInputStream input=new ParcelFileDescriptor.AutoCloseInputStream(socket);ParcelFileDescriptor.AutoCloseOutputStream output=new ParcelFileDescriptor.AutoCloseOutputStream(socket)){
            JSONObject response;
            try{JSONObject request=SharedLibraryProtocol.readFrame(input);synchronized(LocalSharing.class){LocalSharing.authenticate(getContext(),caller);if(caller!=Process.myUid()&&!LocalSharing.recordOnlyMethod(request.optString("method")))throw new SecurityException("共享接口仅允许学习记录交换");response=SharedLibraryProtocol.exchange(store,request);}}
            catch(SecurityException denied){response=SharedLibraryProtocol.error("DENIED","同机共享未开启或已撤销授权");}
            catch(Exception invalid){response=SharedLibraryProtocol.error("BAD_REQUEST","学习库请求格式不正确");}
            try{SharedLibraryProtocol.writeFrame(output,response);}
            catch(Exception failed){SharedLibraryProtocol.writeFrame(output,SharedLibraryProtocol.error("READ_WRITE_FAILED","学习库响应过大或连接已关闭"));}
        }catch(Exception ignored){}
    }
    @Override public Bundle call(String authority,String method,String arg,Bundle extras){authenticate();return call(method,arg,extras);}
    @Override public Cursor query(Uri uri,String[] projection,String selection,String[] selectionArgs,String sortOrder){throw unsupported();}
    @Override public Cursor query(Uri uri,String[] projection,String selection,String[] selectionArgs,String sortOrder,CancellationSignal cancellation){throw unsupported();}
    @Override public Cursor query(Uri uri,String[] projection,Bundle args,CancellationSignal cancellation){throw unsupported();}
    @Override public String getType(Uri uri){throw unsupported();}
    @Override public String getTypeAnonymous(Uri uri){throw unsupported();}
    @Override public Uri insert(Uri uri,ContentValues values){throw unsupported();}
    @Override public Uri insert(Uri uri,ContentValues values,Bundle extras){throw unsupported();}
    @Override public int bulkInsert(Uri uri,ContentValues[] values){throw unsupported();}
    @Override public int delete(Uri uri,String selection,String[] selectionArgs){throw unsupported();}
    @Override public int delete(Uri uri,Bundle extras){throw unsupported();}
    @Override public int update(Uri uri,ContentValues values,String selection,String[] selectionArgs){throw unsupported();}
    @Override public int update(Uri uri,ContentValues values,Bundle extras){throw unsupported();}
    @Override public ParcelFileDescriptor openFile(Uri uri,String mode) throws FileNotFoundException {throw unsupported();}
    @Override public ParcelFileDescriptor openFile(Uri uri,String mode,CancellationSignal cancellation) throws FileNotFoundException {throw unsupported();}
    @Override public AssetFileDescriptor openAssetFile(Uri uri,String mode) throws FileNotFoundException {throw unsupported();}
    @Override public AssetFileDescriptor openAssetFile(Uri uri,String mode,CancellationSignal cancellation) throws FileNotFoundException {throw unsupported();}
    @Override public AssetFileDescriptor openTypedAssetFile(Uri uri,String type,Bundle options) throws FileNotFoundException {throw unsupported();}
    @Override public AssetFileDescriptor openTypedAssetFile(Uri uri,String type,Bundle options,CancellationSignal cancellation) throws FileNotFoundException {throw unsupported();}
    @Override public String[] getStreamTypes(Uri uri,String filter){throw unsupported();}
    @Override public Uri canonicalize(Uri uri){throw unsupported();}
    @Override public Uri uncanonicalize(Uri uri){throw unsupported();}
    @Override public boolean refresh(Uri uri,Bundle args,CancellationSignal cancellation){throw unsupported();}
    @Override public ContentProviderResult[] applyBatch(ArrayList<ContentProviderOperation> operations){throw unsupported();}
    @Override public ContentProviderResult[] applyBatch(String authority,ArrayList<ContentProviderOperation> operations){throw unsupported();}
    @Override public void dump(java.io.FileDescriptor descriptor,java.io.PrintWriter writer,String[] args){throw unsupported();}
}
