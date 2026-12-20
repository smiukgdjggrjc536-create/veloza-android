package com.veloza.app

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

data class BackendOption(val id:String,val label:String,val mimeType:String,val estimatedBytes:Long?)
data class BackendJob(val jobId:String,val status:String,val options:List<BackendOption>,val errorCode:String?)\ndata class BackendProvider(val source:String,val name:String,val enabled:Boolean,val urlHosts:List<String>)

object BackendApi {
    private const val BASE_URL="https://veloza-backend.manikmia13151555.workers.dev"
    suspend fun findProviderSource(videoUrl:String):String?=withContext(Dispatchers.IO){\n        val host=runCatching{java.net.URI(videoUrl).host?.lowercase()}.getOrNull()?:return@withContext null\n        val data=request("/v1/providers","GET",null);val providers=data.optJSONArray("providers")?:JSONArray()\n        for(i in 0 until providers.length()){val p=providers.optJSONObject(i)?:continue;if(!p.optBoolean("enabled"))continue\n            val hosts=p.optString("urlHosts").split(",").map{it.trim().lowercase()}.filter{it.isNotBlank()}\n            if(hosts.any{host==it||host.endsWith("."+it)})return@withContext p.optString("source").takeIf{it.isNotBlank()}\n        };null\n    }\n    suspend fun createJob(source:String,videoUrl:String):BackendJob=withContext(Dispatchers.IO){
        parseJob(request("/v1/jobs","POST",JSONObject().put("source",source).put("url",videoUrl)))
    }
    suspend fun selectOption(jobId:String,optionId:String):String=withContext(Dispatchers.IO){
        val result=request("/v1/jobs/$jobId/select","POST",JSONObject().put("optionId",optionId))
        result.optString("downloadUrl").takeIf{it.startsWith("https://")}?:throw IllegalStateException("সার্ভার নিরাপদ download link দেয়নি।")
    }
    suspend fun getJob(jobId:String):BackendJob=withContext(Dispatchers.IO){parseJob(request("/v1/jobs/$jobId","GET",null))}
    suspend fun cancelJob(jobId:String):String=withContext(Dispatchers.IO){request("/v1/jobs/$jobId/cancel","POST",JSONObject()).optString("status","cancelled")}
    private fun request(path:String,method:String,body:JSONObject?):JSONObject{
        val connection=(URL(BASE_URL+path).openConnection() as HttpURLConnection).apply{
            requestMethod=method;connectTimeout=12000;readTimeout=15000;instanceFollowRedirects=false
            setRequestProperty("Accept","application/json")
            if(body!=null){doOutput=true;setRequestProperty("Content-Type","application/json; charset=utf-8")}
        }
        try{
            if(body!=null)connection.outputStream.use{it.write(body.toString().toByteArray(Charsets.UTF_8))}
            val code=connection.responseCode
            val text=(if(code in 200..299)connection.inputStream else connection.errorStream)?.bufferedReader()?.use{it.readText()}.orEmpty()
            val json=runCatching{JSONObject(text)}.getOrElse{throw IllegalStateException("সার্ভার থেকে সঠিক response পাওয়া যায়নি।")}
            if(code !in 200..299)throw IllegalStateException(json.optString("error").ifBlank{"HTTP_$code"})
            return json
        }finally{connection.disconnect()}
    }
    private fun parseJob(json:JSONObject):BackendJob{
        val array=json.optJSONArray("options")?:JSONArray()
        val options=buildList{
            for(i in 0 until array.length()){
                val item=array.optJSONObject(i)?:continue
                val id=item.optString("id");val label=item.optString("label")
                if(id.isNotBlank()&&label.isNotBlank())add(BackendOption(id,label,item.optString("mimeType","application/octet-stream"),if(item.has("estimatedBytes")&&!item.isNull("estimatedBytes"))item.optLong("estimatedBytes") else null))
            }
        }
        return BackendJob(json.optString("jobId"),json.optString("status","unknown"),options,json.optString("errorCode").takeIf{it.isNotBlank()})
    }
}