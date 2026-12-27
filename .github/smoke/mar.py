import socket,json,base64,time
class M:
    def __init__(s,port=2828,t=60):
        e=time.time()+t
        while 1:
            try: s.k=socket.create_connection(('127.0.0.1',port),90); break
            except OSError:
                if time.time()>e: raise
                time.sleep(.5)
        s.i=0; s.rd(); s.c('WebDriver:NewSession',{'strictFileInteractability':False}); s.c('Marionette:SetContext',{'value':'chrome'})
    def rd(s):
        n=b''
        while 1:
            b=s.k.recv(1)
            if not b: raise EOFError
            if b==b':':break
            n+=b
        d=b''
        while len(d)<int(n): d+=s.k.recv(int(n)-len(d))
        return json.loads(d)
    def c(s,n,p={}):
        s.i+=1;m=json.dumps([0,s.i,n,p]).encode(); s.k.sendall(str(len(m)).encode()+b':'+m); r=s.rd()
        if r[2]: raise Exception(r[2])
        return r[3]
    def js(s,x,*a): return s.c('WebDriver:ExecuteAsyncScript',{'script':'const done=arguments[arguments.length-1];(async(...args)=>{'+x+'})(...arguments).then(r=>done(r??null),e=>done("ERR "+e+" "+e.stack))','args':list(a),'scriptTimeout':60000,'newSandbox':False})['value']
