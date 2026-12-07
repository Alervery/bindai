package io.github.alervery.bindai;
import org.junit.Test;
import java.io.*;
import static org.junit.Assert.*;
public class CloudMediaFileTest {
    @Test public void copiesFullFileUpToLimit() throws Exception {byte[] bytes=new byte[150000];bytes[149999]=7;ByteArrayOutputStream output=new ByteArrayOutputStream();CloudMediaFile.copy(new ByteArrayInputStream(bytes),output,bytes.length,()->false);assertArrayEquals(bytes,output.toByteArray());}
    @Test public void rejectsEmptyAndOversizedFiles(){assertThrows(IOException.class,()->CloudMediaFile.copy(new ByteArrayInputStream(new byte[0]),new ByteArrayOutputStream(),100,()->false));assertThrows(IOException.class,()->CloudMediaFile.copy(new ByteArrayInputStream(new byte[101]),new ByteArrayOutputStream(),100,()->false));}
    @Test public void cancelledSelectionWritesNothing(){ByteArrayOutputStream output=new ByteArrayOutputStream();assertThrows(IOException.class,()->CloudMediaFile.copy(new ByteArrayInputStream(new byte[100]),output,100,()->true));assertEquals(0,output.size());}
}
