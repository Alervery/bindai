package io.github.alervery.bindai;
import java.io.*;
import java.util.function.BooleanSupplier;

/** Copies an explicitly selected file without loading the whole media into memory. */
final class CloudMediaFile {
    static void copy(InputStream input,OutputStream output,long limit,BooleanSupplier cancelled) throws IOException {
        if(input==null)throw new IOException("无法读取文件");
        byte[] buffer=new byte[65536];long size=0;int n;
        while((n=input.read(buffer))!=-1){
            if(cancelled.getAsBoolean())throw new IOException("已取消");
            size+=n;
            if(size>limit)throw new IOException("文件超过云转写服务大小限制");
            output.write(buffer,0,n);
        }
        if(cancelled.getAsBoolean())throw new IOException("已取消");
        if(size==0)throw new IOException("音视频文件为空");
    }
}
