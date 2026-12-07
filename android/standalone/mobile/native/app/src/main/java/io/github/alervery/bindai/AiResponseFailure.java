package io.github.alervery.bindai;

import org.json.JSONObject;

final class AiResponseFailure extends Exception {
    final JSONObject diagnostic;
    AiResponseFailure(Exception cause,String raw,String partial,int status,boolean complete) throws Exception {
        super(cause.getMessage(),cause);
        Throwable original=cause.getCause()==null?cause:cause.getCause();
        diagnostic=new JSONObject().put("errorType",original.getClass().getSimpleName()).put("errorMessage",original.getMessage())
            .put("rawResponse",raw).put("partialModelText",partial).put("httpStatus",status).put("responseComplete",complete);
    }
    static java.io.InputStream capture(java.io.InputStream input,java.io.ByteArrayOutputStream raw) {
        return new java.io.FilterInputStream(input) {
            @Override public int read() throws java.io.IOException { int value=in.read();if(value!=-1)raw.write(value);return value; }
            @Override public int read(byte[] bytes,int offset,int length) throws java.io.IOException { int count=in.read(bytes,offset,length);if(count>0)raw.write(bytes,offset,count);return count; }
        };
    }
}
