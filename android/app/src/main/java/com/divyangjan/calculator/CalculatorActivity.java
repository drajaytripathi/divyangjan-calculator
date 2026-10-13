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
import android.widget.SeekBar;
import android.widget.EditText;
import android.widget.TextView;
import android.widget.Toast;
import android.app.AlertDialog;
import android.content.Context;
import android.graphics.Matrix;
import android.graphics.drawable.Drawable;
import android.view.GestureDetector;
import android.view.ScaleGestureDetector;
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
    @Override public void onBackPressed(){
        if(mode.equals("pdf")) { calculator(); }
        else if(mode.equals("unlock")) {
            if(licence != null && !licence.canEdit()) {
                // Trial expired and not purchased: compulsory unlock page, cannot back out
                moveTaskToBack(true);
            } else {
                calculator();
            }
        }
        else super.onBackPressed();
    }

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
            if (!licence.canEdit()) {
                licence.openUnlock();
                return;
            }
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
        final int total=renderer.getPageCount();
        LinearLayout x=new LinearLayout(this); x.setOrientation(LinearLayout.VERTICAL);
        final TextView bar=new TextView(this); x.addView(bar);
        final PdfPageView v=new PdfPageView(this);
        x.addView(v,new LinearLayout.LayoutParams(-1,0,1));

        // Navigation row: a page slider (scrub through 867 pages fast) + a jump
        // button (type an exact page number) + Back. Slider is 0-based; page is too.
        LinearLayout nav=new LinearLayout(this); nav.setOrientation(LinearLayout.HORIZONTAL);
        final SeekBar slider=new SeekBar(this);
        slider.setMax(total-1);
        slider.setLayoutParams(new LinearLayout.LayoutParams(0,-2,1));
        nav.addView(slider);
        Button jump=new Button(this); jump.setText("Go to"); jump.setOnClickListener(b->promptPage(total,v,bar,slider)); nav.addView(jump);
        Button back=new Button(this); back.setText("Back"); back.setOnClickListener(ignored->calculator()); nav.addView(back);
        x.addView(nav);

        // While scrubbing, only update the page number text in the header bar.
        // The actual PDF page is rendered ONLY when the user releases the thumb
        // (onStopTrackingTouch), preventing rapid concurrent PdfRenderer page opens and OOM crashes.
        slider.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener(){
            @Override public void onProgressChanged(SeekBar s,int val,boolean fromUser){
                if(fromUser){
                    bar.setText(" Gazette  •  Page "+(val+1)+" / "+total);
                }
            }
            @Override public void onStartTrackingTouch(SeekBar s){}
            @Override public void onStopTrackingTouch(SeekBar s){
                page = s.getProgress();
                showPage(v, bar, slider);
            }
        });

        setContentView(x); page=0; showPage(v,bar,slider);
    }

    /** Number-entry dialog to jump straight to a page (1-based for humans). */
    void promptPage(final int total,final PdfPageView v,final TextView bar,final SeekBar slider){
        final EditText input=new EditText(this);
        input.setInputType(android.text.InputType.TYPE_CLASS_NUMBER);
        input.setHint("1 - "+total);
        new AlertDialog.Builder(this)
            .setTitle("Go to page")
            .setView(input)
            .setPositiveButton("Go",(d,w)->{
                String s=input.getText().toString().trim();
                if(s.isEmpty()) return;
                try{
                    int n=Integer.parseInt(s);
                    if(n<1) n=1; if(n>total) n=total;
                    page=n-1; showPage(v,bar,slider);
                }catch(NumberFormatException ignored){}
            })
            .setNegativeButton("Cancel",null)
            .show();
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

    void showPage(PdfPageView v,TextView bar,final SeekBar slider){
        final PdfRenderer.Page p=renderer.openPage(page);
        final int width=Math.min(p.getWidth()*2,2048);
        final int height=(int)(p.getHeight()*((float)width/p.getWidth()));
        bar.setText(" Gazette  •  Page "+(page+1)+" / "+renderer.getPageCount());
        // Keep the slider in step with the page shown (covers swipe, jump, and
        // programmatic changes; the user-drag path is guarded in the listener).
        if(slider!=null) slider.setProgress(page);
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
                v.setImageBitmap(b);   // resets zoom to fit-centre for the new page
                if(old!=null&&!old.isRecycled()) old.recycle();
            });
        },"pdf-page").start();
        // Page-turn gestures live inside the zoomable view; wire them here so the
        // activity keeps ownership of the current page index.
        final int count=renderer.getPageCount();
        v.pageRight=()->{ if(page<count-1){ page++; showPage(v,bar,slider); } };
        v.pageLeft =()->{ if(page>0){ page--; showPage(v,bar,slider); } };
        v.pageDown =()->{ if(page<count-1){ page++; showPage(v,bar,slider); } };
        v.pageUp   =()->{ if(page>0){ page--; showPage(v,bar,slider); } };
    }

    /**
     * An ImageView that shows a single gazette page and lets the user pinch to
     * zoom, drag to pan while zoomed, and double-tap to zoom in / out. When the
     * page is shown fit-to-screen (not zoomed), a horizontal or vertical fling
     * turns the page; the four Runnable callbacks are supplied by the activity.
     * All transforms run through a Matrix, so the rendered bitmap is simply
     * scaled - sharp to ~2x, soft beyond that (Scope 1 by design).
     */
    static final class PdfPageView extends ImageView {
        final Matrix drawMatrix = new Matrix();
        final Matrix baseMatrix = new Matrix();
        final float[] vals = new float[9];
        float scale = 1f;
        static final float MIN_SCALE = 1f, MAX_SCALE = 6f, SWIPE = 80f, DOUBLE_TAP_SCALE = 2.5f;
        ScaleGestureDetector scaleDetector;
        GestureDetector tapDetector;
        int mode = 0; static final int NONE = 0, DRAG = 1;
        float lastX, lastY, downX, downY;
        Runnable pageLeft, pageRight, pageUp, pageDown;

        PdfPageView(Context c){
            super(c);
            setScaleType(ScaleType.MATRIX);
            scaleDetector = new ScaleGestureDetector(c, new ScaleGestureDetector.SimpleOnScaleGestureListener(){
                @Override public boolean onScale(ScaleGestureDetector d){
                    float target = scale * d.getScaleFactor();
                    float clamped = Math.max(MIN_SCALE, Math.min(MAX_SCALE, target));
                    float applied = clamped / scale;
                    scale = clamped;
                    drawMatrix.postScale(applied, applied, d.getFocusX(), d.getFocusY());
                    clamp(); setImageMatrix(drawMatrix);
                    return true;
                }
            });
            tapDetector = new GestureDetector(c, new GestureDetector.SimpleOnGestureListener(){
                @Override public boolean onDown(MotionEvent e){ return true; }
                @Override public boolean onDoubleTap(MotionEvent e){
                    if (scale > 1.01f) reset();
                    else zoomTo(DOUBLE_TAP_SCALE, e.getX(), e.getY());
                    return true;
                }
            });
        }

        @Override public void setImageBitmap(Bitmap bm){
            super.setImageBitmap(bm);
            post(this::reset);
        }

        void reset(){
            scale = 1f;
            drawMatrix.set(baseMatrix);
            Drawable d = getDrawable();
            if (d == null || getWidth() == 0 || getHeight() == 0){ setImageMatrix(drawMatrix); return; }
            float iw = d.getIntrinsicWidth(), ih = d.getIntrinsicHeight();
            float vw = getWidth(), vh = getHeight();
            float s = Math.min(vw / iw, vh / ih);
            baseMatrix.setScale(s, s);
            baseMatrix.postTranslate((vw - iw * s) / 2f, (vh - ih * s) / 2f);
            drawMatrix.set(baseMatrix);
            setImageMatrix(drawMatrix);
        }

        void zoomTo(float target, float fx, float fy){
            float applied = target / scale;
            scale = target;
            drawMatrix.postScale(applied, applied, fx, fy);
            clamp(); setImageMatrix(drawMatrix);
        }

        void clamp(){
            Drawable d = getDrawable();
            if (d == null) return;
            drawMatrix.getValues(vals);
            float cur = vals[Matrix.MSCALE_X];
            float iw = d.getIntrinsicWidth() * cur;
            float ih = d.getIntrinsicHeight() * cur;
            float vw = getWidth(), vh = getHeight();
            float tx = vals[Matrix.MTRANS_X], ty = vals[Matrix.MTRANS_Y];
            float minTx, maxTx, minTy, maxTy;
            if (iw <= vw){ minTx = maxTx = (vw - iw) / 2f; }
            else { maxTx = 0f; minTx = vw - iw; }
            if (ih <= vh){ minTy = maxTy = (vh - ih) / 2f; }
            else { maxTy = 0f; minTy = vh - ih; }
            vals[Matrix.MTRANS_X] = Math.max(minTx, Math.min(maxTx, tx));
            vals[Matrix.MTRANS_Y] = Math.max(minTy, Math.min(maxTy, ty));
            drawMatrix.setValues(vals);
        }

        @Override public boolean onTouchEvent(MotionEvent e){
            scaleDetector.onTouchEvent(e);
            tapDetector.onTouchEvent(e);
            switch (e.getActionMasked()){
                case MotionEvent.ACTION_DOWN:
                    mode = DRAG; lastX = downX = e.getX(); lastY = downY = e.getY();
                    break;
                case MotionEvent.ACTION_POINTER_DOWN:
                    mode = NONE; // a pinch begins; stop treating drags as pans/flings
                    break;
                case MotionEvent.ACTION_MOVE:
                    if (mode == DRAG && scale > 1.01f && !scaleDetector.isInProgress()){
                        drawMatrix.postTranslate(e.getX() - lastX, e.getY() - lastY);
                        clamp(); setImageMatrix(drawMatrix);
                        lastX = e.getX(); lastY = e.getY();
                    }
                    break;
                case MotionEvent.ACTION_UP:
                    if (mode == DRAG && scale <= 1.01f){
                        float dx = e.getX() - downX, dy = e.getY() - downY;
                        if (dx < -SWIPE && pageRight != null) pageRight.run();
                        else if (dx > SWIPE && pageLeft != null) pageLeft.run();
                        else if (dy < -SWIPE && pageDown != null) pageDown.run();
                        else if (dy > SWIPE && pageUp != null) pageUp.run();
                    }
                    mode = NONE;
                    break;
                case MotionEvent.ACTION_CANCEL:
                    mode = NONE;
                    break;
            }
            return true;
        }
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

