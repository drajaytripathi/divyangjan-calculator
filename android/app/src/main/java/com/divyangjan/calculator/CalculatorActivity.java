package com.divyangjan.calculator;

import android.Manifest;
import android.app.Activity;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.pdf.PdfRenderer;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.os.ParcelFileDescriptor;
import android.provider.MediaStore;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;

/**
 * The shared calculator logic.
 *
 * This class deliberately contains no advertising code whatsoever: the
 * `basic` edition builds an empty MainActivity subclass of it, so that APK
 * carries no ad SDK, no ad views and no ad configuration. The `ad` edition
 * provides its own MainActivity subclass; it differs only in what it knows
 * about access (the trial clock and the Play Billing unlock), never in what
 * it puts on the screen.
 */
public class CalculatorActivity extends Activity {
    WebView web;
    Handler h = new Handler(Looper.getMainLooper());
    PdfRenderer renderer;
    ParcelFileDescriptor pdfFd;
    int page;
    float touchX;
    String mode = "splash";
    ValueCallback<Uri[]> fileChooserCb;
    static final int REQ_PICK = 1001;
    static final int REQ_WRITE = 1002;

    @Override public void onCreate(Bundle s){super.onCreate(s); showSplash();}
    @Override protected void onDestroy(){closePdf(); super.onDestroy();}
    @Override public void onBackPressed(){ if(mode.equals("pdf")||mode.equals("unlock")) calculator(); else super.onBackPressed(); }

    /** The monetised edition re-queries Play and re-checks the trial here. */
    @Override protected void onResume(){
        super.onResume();
        Licence l=licence; if(l==null) return;
        l.onResume();
    }

    void closePdf(){
        try{if(renderer!=null) renderer.close();}catch(Exception ignored){} renderer=null;
        try{if(pdfFd!=null) pdfFd.close();}catch(Exception ignored){} pdfFd=null;
        try{if(pageBitmap!=null&&!pageBitmap.isRecycled()) pageBitmap.recycle();}catch(Exception ignored){} pageBitmap=null;
    }

    void showSplash(){
        mode="splash";
        LinearLayout x=new LinearLayout(this); x.setOrientation(LinearLayout.VERTICAL); x.setGravity(Gravity.CENTER); x.setBackgroundColor(Color.WHITE);
        ImageView iv=new ImageView(this); iv.setImageResource(R.drawable.logo); iv.setAdjustViewBounds(true);
        x.addView(iv,new LinearLayout.LayoutParams(720,LinearLayout.LayoutParams.WRAP_CONTENT));
        TextView t=new TextView(this); t.setText("Divyangjan Calculator\nA Team Vinyasvastha Foundation\nA movement for better shared future"); t.setTextColor(Color.rgb(27,79,156)); t.setTextSize(18); t.setGravity(Gravity.CENTER); x.addView(t);
        setContentView(x); h.postDelayed(this::calculator,1000);
    }

    void calculator(){
        mode="calculator"; closePdf();
        LinearLayout root=new LinearLayout(this); root.setOrientation(LinearLayout.VERTICAL);
        if(web!=null){try{web.destroy();}catch(Exception ignored){} web=null;}
        web=new WebView(this); web.getSettings().setJavaScriptEnabled(true);
        web.setWebViewClient(new WebViewClient());
        // Let the page's Load-case button open the real system file picker.
        web.setWebChromeClient(new WebChromeClient(){
            @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p){
                if(fileChooserCb!=null) fileChooserCb.onReceiveValue(null);
                fileChooserCb=cb;
                try{ startActivityForResult(p.createIntent(), REQ_PICK); }
                catch(Exception e){ fileChooserCb=null; Toast.makeText(CalculatorActivity.this,"No file picker available",Toast.LENGTH_SHORT).show(); return false; }
                return true;
            }
        });
        // Expose Save-case to JavaScript so it writes into the user-accessible
        // Downloads folder (a plain blob: download is dropped by the WebView).
        web.addJavascriptInterface(new CaseStore(), "CaseStore");
        // The real app version, so the About tab shows "2.2" and not the engine's
        // version. Harmless in the personal edition: it only reads BuildConfig.
        web.addJavascriptInterface(new AppVersion(), "AppVersion");
        // Trial / unlock state, so the page can grey out editing when read-only.
        // The personal edition's licence answers "always full" and does nothing.
        licence = LicenceFactory.create(this);
        if (licence instanceof AlwaysUnlockedLicence == false) {
            web.addJavascriptInterface(bridge = new LicenceBridge(), "Licence");
            bridge.attach(licence);
        }
        web.loadUrl("file:///android_asset/divyangjan-calculator.html");
        root.addView(web,new LinearLayout.LayoutParams(-1,0,1));
        // Bottom button: opens the official gazette PDF viewer. This used to live
        // as "Know More" inside the Menu popup that was removed; it is now a
        // direct button so the gazette stays reachable from the main screen.
        Button gazette=new Button(this); gazette.setText("Official Gazette GOI"); gazette.setOnClickListener(b->pdf());
        root.addView(gazette,new LinearLayout.LayoutParams(-1,-2));
        setContentView(root);
    }

    Licence licence;
    LicenceBridge bridge;

    /** Called by the licence implementation once it knows the current state. */
    void publishState(){
        if(bridge==null) return;
        Licence l=licence; if(l==null) return;
        try{
            String id=l.activationId()==null?"":l.activationId().replace("\\","\\\\").replace("'","\\'");
            web.evaluateJavascript(
                "window.divyangjanLicence && window.divyangjanLicence.onState('"+l.state().name().toLowerCase()+"',"+
                (l.daysLeft()==null?-1:l.daysLeft())+","+l.daysElapsed()+",'"+id+"')", null);
        }catch(Exception ignored){}
    }

    /**
     * Called by the monetised edition's licence right before the unlock screen
     * replaces the content view. Marking the mode makes Back - the hardware
     * button, the back gesture, and the screen's own Back button - return to
     * the calculator instead of closing the app.
     */
    void enterUnlockMode(){ mode="unlock"; }

    void pdf(){
        mode="pdf";
        try{openPdf(); }catch(Exception e){Toast.makeText(this,"Unable to open gazette: "+e.getMessage(),Toast.LENGTH_LONG).show(); calculator();}
    }

    void openPdf() throws Exception{
        closePdf();
        pdfFd=openSeekablePdfFd("gazette.pdf");
        renderer=new PdfRenderer(pdfFd);
        LinearLayout x=new LinearLayout(this); x.setOrientation(LinearLayout.VERTICAL);
        TextView bar=new TextView(this); x.addView(bar);
        ImageView v=new ImageView(this); v.setScaleType(ImageView.ScaleType.FIT_CENTER);
        x.addView(v,new LinearLayout.LayoutParams(-1,0,1));
        Button back=new Button(this); back.setText("Back"); back.setOnClickListener(ignored->calculator()); x.addView(back);
        setContentView(x); page=0; showPage(v,bar);
    }

    ParcelFileDescriptor openSeekablePdfFd(String assetName) throws Exception{
        // The gazette is ~70 MB; copying it from the APK to the cache on every
        // open froze the app for seconds. Copy it once, then reuse the cache.
        File out=new File(getCacheDir(),"gazette.pdf");
        if(!out.exists()||out.length()==0){
            File tmp=new File(getCacheDir(),"gazette.pdf.tmp");
            InputStream in=getAssets().open(assetName);
            FileOutputStream fos=new FileOutputStream(tmp);
            byte[] buf=new byte[65536];
            int n;
            while((n=in.read(buf))>0) fos.write(buf,0,n);
            fos.close(); in.close();
            if(!tmp.renameTo(out)){ tmp.delete(); throw new java.io.IOException("could not stage gazette.pdf"); }
        }
        return ParcelFileDescriptor.open(out, ParcelFileDescriptor.MODE_READ_ONLY);
    }

    Bitmap pageBitmap;

    void showPage(ImageView v,TextView bar){
        final PdfRenderer.Page p=renderer.openPage(page);
        final int width=Math.min(p.getWidth()*2,2048);
        final int height=(int)(p.getHeight()*((float)width/p.getWidth()));
        bar.setText(" Gazette  •  Page "+(page+1)+" / "+renderer.getPageCount());
        // Render off the main thread so fast swipes cannot ANR, and recycle the
        // previous bitmap before replacing it so memory cannot pile up.
        new Thread(()->{
            Bitmap b=Bitmap.createBitmap(width,height,Bitmap.Config.ARGB_8888);
            b.eraseColor(Color.WHITE);
            p.render(b,null,null,PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY);
            p.close();
            h.post(()->{
                if(renderer==null){ b.recycle(); return; } // screen closed meanwhile
                Bitmap old=pageBitmap;
                pageBitmap=b;
                v.setImageBitmap(b);
                if(old!=null&&!old.isRecycled()) old.recycle();
            });
        },"pdf-page").start();
        v.setOnTouchListener((view,event)->{
            if(event.getAction()==MotionEvent.ACTION_DOWN) touchX=event.getX();
            else if(event.getAction()==MotionEvent.ACTION_UP){
                float dx=event.getX()-touchX;
                if(dx<-80&&page<renderer.getPageCount()-1){page++;showPage(v,bar);}
                else if(dx>80&&page>0){page--;showPage(v,bar);}
            }
            return true;
        });
    }

    @Override protected void onActivityResult(int req,int res,Intent data){
        if(req==REQ_PICK){
            // Hand the picked file(s) back to the page's <input type=file>.
            Uri[] uris = (res==RESULT_OK && data!=null && data.getData()!=null) ? new Uri[]{data.getData()} : null;
            if(fileChooserCb!=null){ fileChooserCb.onReceiveValue(uris); fileChooserCb=null; }
            return;
        }
        if(req==REQ_WRITE){ // legacy (<29) write-permission result: the pending save is retried by the caller.
            super.onActivityResult(req,res,data);
            return;
        }
        super.onActivityResult(req,res,data);
    }

    /**
     * Bridge exposed to the page as `window.CaseStore`, so the Save-case button
     * can write a case file into the user-accessible Downloads folder. The page
     * prefers this when present and falls back to a plain download otherwise
     * (e.g. in a desktop browser), keeping the same HTML usable in both.
     */
    public class CaseStore {
        @JavascriptInterface public boolean available(){ return true; }

        /** Saves JSON to Downloads and returns the absolute path written, or null on failure. */
        @JavascriptInterface public String save(String fileName, String json){
            try{
                byte[] bytes = json.getBytes("UTF-8");
                if(Build.VERSION.SDK_INT >= 29){
                    ContentValues v=new ContentValues();
                    v.put(MediaStore.Downloads.DISPLAY_NAME, fileName);
                    v.put(MediaStore.Downloads.MIME_TYPE, "application/json");
                    v.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
                    ContentResolver cr=getContentResolver();
                    Uri uri=cr.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,v);
                    if(uri==null) return null;
                    OutputStream os=cr.openOutputStream(uri);
                    if(os==null) return null;
                    os.write(bytes); os.close();
                    h.post(()->Toast.makeText(CalculatorActivity.this,"Saved to Downloads/"+fileName,Toast.LENGTH_LONG).show());
                    return fileName;
                }
                // Android 6-9: needs the legacy storage permission, then write directly.
                if(checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE)!=PackageManager.PERMISSION_GRANTED){
                    requestPermissions(new String[]{Manifest.permission.WRITE_EXTERNAL_STORAGE},REQ_WRITE);
                    h.post(()->Toast.makeText(CalculatorActivity.this,"Allow storage access, then tap Save case again",Toast.LENGTH_LONG).show());
                    return null;
                }
                File dir=Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
                if(!dir.exists()) dir.mkdirs();
                File f=new File(dir,fileName);
                FileOutputStream fos=new FileOutputStream(f);
                fos.write(bytes); fos.close();
                h.post(()->Toast.makeText(CalculatorActivity.this,"Saved to Downloads/"+fileName,Toast.LENGTH_LONG).show());
                return f.getAbsolutePath();
            }catch(Exception e){
                final String msg=String.valueOf(e.getMessage());
                h.post(()->Toast.makeText(CalculatorActivity.this,"Save failed: "+msg,Toast.LENGTH_LONG).show());
                return null;
            }
        }
    }
}

